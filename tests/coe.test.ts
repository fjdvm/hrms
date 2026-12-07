import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CoeError, employeeCoeFor } from "@/lib/employee-coe";
import type { CoeFiles } from "@/lib/coe-files";
import { openCoe } from "@/lib/coe-download";
import { deliverOfferEmails } from "@/lib/offer-emails";
import { FAKE_PORTAL_URL, FAKE_SECRET, FAKE_SYSTEM, FakePortal, portalFetch } from "./fake-portal";

let db: PGlite;
let portal: FakePortal;
let handle: string;
let manager: string;
let outsider: string;
let files: CoeFiles & { requestUpload: ReturnType<typeof vi.fn>; confirm: ReturnType<typeof vi.fn>; viewUrl: ReturnType<typeof vi.fn>; put: ReturnType<typeof vi.fn> };
let counter = 0;
let at = "2026-12-01T02:00:00Z"; // 1 Dec 2026, 10:00 in Manila
const clock = () => new Date(at);
const staff = { id: "u-ada", name: "Ada Okafor", username: "ada", email: "ada@example.test", role: "HR Officer" };
const boss = { id: "u-bea", name: "Bea Manager", username: "bea", email: "bea@example.test", role: "HRMS Manager" };
beforeEach(async () => {
  at = "2026-12-01T02:00:00Z";
  counter = 0;
  files = {
    requestUpload: vi.fn(async () => ({ fileId: `file-${++counter}`, uploadUrl: "https://upload.test/put" })),
    confirm: vi.fn(async () => {}),
    viewUrl: vi.fn(async (fileId: string) => `https://files.test/${fileId}`),
    put: vi.fn(async () => {}),
  } as never;
  db = new PGlite();
  for (const fixture of ["careers-job-postings.sql", "careers-applications.sql"]) await db.exec(await readFile(new URL(`./fixtures/${fixture}`, import.meta.url), "utf8"));
  await db.exec(`CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text NOT NULL, email text NOT NULL UNIQUE)`);
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter((n) => n.endsWith(".sql")).sort()) await db.exec(await readFile(new URL(name, directory), "utf8"));
  await db.exec(`CREATE SCHEMA neon_auth; CREATE TABLE neon_auth."user" (id text PRIMARY KEY);`);
  portal = new FakePortal();
  handle = portal.signIn(staff, ["Employee Information", "Performance"]);
  manager = portal.signIn(boss, ["Employee Information"]);
  outsider = portal.signIn({ ...staff, id: "u-bo", username: "bo", name: "Bo Dela Cruz" }, ["Performance"]);
  vi.stubGlobal("fetch", portalFetch(portal));
  vi.stubEnv("PORTAL_URL", FAKE_PORTAL_URL);
  vi.stubEnv("PORTAL_SYSTEM_NAME", FAKE_SYSTEM);
  vi.stubEnv("PORTAL_SYSTEM_SECRET", FAKE_SECRET);
  vi.stubEnv("HRMS_DEV_BYPASS", "");
  vi.stubEnv("HRMS_EMPLOYEE_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"));
  vi.stubEnv("API_GATEWAY_URL", "");
  await db.exec(`INSERT INTO job_postings (id,title,department,description,requirements,employment_type,location,required_documents,screening_criteria,status)
    VALUES ('posting-1','Cashier','Retail','','','Full time','Cainta branch','[]','[]','open');
    INSERT INTO applicant_profiles VALUES ('person-1','Live profile name','maria@example.test');
    INSERT INTO applications (applicant_id,job_posting_id,reference_number,status,profile_snapshot,documents_snapshot,consented_at)
    VALUES ('person-1','posting-1','REF-1','Offer','{"fullName":"Maria Santos"}'::jsonb,'[]'::jsonb,now())`);
  const applicationId = (await db.query<{ id: number }>(`SELECT id FROM applications LIMIT 1`)).rows[0].id;
  await db.query(`INSERT INTO hrms_offers (application_id,status,monthly_salary,start_date,employment_type,schedule,probation,reports_to,branch,created_by_name,replied_at)
    VALUES ($1,'Accepted',19000,'2026-11-20','Full-time','Mon-Fri','6 months','Liza','Cainta','Ada','2026-10-29 03:00:00+00')`, [applicationId]);
  await db.query(`INSERT INTO hrms_employees (employee_number,offer_id,application_id,full_name,email,position,branch,start_date,monthly_salary,employment_type,schedule,probation,reports_to,hired_by_name,probation_end_date)
    VALUES ('BR-EMP-0001',1,$1,'Maria Santos','maria@example.test','Cashier','Cainta','2026-11-20',19000,'Full-time','Mon-Fri','6 months','Liza','Ada','2027-05-20')`, [applicationId]);
  await db.exec(`UPDATE hrms_employees SET status = 'Regular', start_date = '2026-06-01', probation_end_date = '2026-12-01'`);
  await db.exec(`DELETE FROM hrms_employee_audit`);
  await db.exec(`UPDATE hrms_employees SET email = 'maria.work@brenraphaels.test'`); // the work email must never receive it
});
afterEach(async () => { await db.close(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const certificates = (...session: [session?: string | undefined]) => employeeCoeFor(session.length ? session[0] : manager, db, files, clock, () => "https://hrms.test");
const rows = async (table: string) => (await db.query<Record<string, any>>(`SELECT * FROM ${table} ORDER BY 1`)).rows; // eslint-disable-line @typescript-eslint/no-explicit-any
const refused = async (run: Promise<unknown>) => run.then(() => "ok", (error) => (error instanceof CoeError ? error.reason : error));
const events = async () => (await db.query<{ payload: Record<string, any> }>(`SELECT payload FROM hrms_audit_outbox WHERE payload->>'action' LIKE 'certificate_of_employment.%' ORDER BY payload->>'action'`)).rows.map((row) => row.payload); // eslint-disable-line @typescript-eslint/no-explicit-any
const emails = async () => (await db.query<{ id: string; payload: { to: string; body: string; title: string } }>(`SELECT id, payload FROM hrms_offer_emails WHERE id LIKE 'coe.link:%' ORDER BY id`)).rows;
const pdfText = () => Buffer.from(files.put.mock.calls.at(-1)![1] as Uint8Array).toString("latin1");
const tokenIn = (body: string) => body.match(/\/coe\/([A-Za-z0-9_-]{43})/)![1];
const resign = (status = "Resigned") => db.exec(`UPDATE hrms_employees SET status = '${status}'; INSERT INTO hrms_resignations (employee_id, received_on, last_working_day, letter_file_id, letter_file_name, reason, rehire_eligible, email_employee, recorded_by_id, recorded_by_name)
  VALUES (1, '2026-11-30', '2026-12-31', 'letter-1', 'Letter.pdf', 'Better opportunity', true, false, 'u-ada', 'Ada Okafor')`);

it("issues a certificate without compensation: the PDF is stored, the snapshot has no pay, and only a 7-day link goes to the personal email", async () => {
  const id = await certificates().issue(1, "without");
  expect(files.put.mock.calls[0][0]).toBe("https://upload.test/put");
  expect(files.confirm).toHaveBeenCalledWith("file-1");
  expect(pdfText().startsWith("%PDF-1.4")).toBe(true);
  expect(pdfText()).toContain("Maria Santos");
  expect(pdfText()).toContain("Cashier");
  expect(pdfText()).not.toContain("19,000");
  const [coe] = await db.query<Record<string, any>>(`SELECT * FROM hrms_coe`).then((r) => r.rows); // eslint-disable-line @typescript-eslint/no-explicit-any
  expect(coe).toMatchObject({ id, employee_id: 1, with_compensation: false, file_id: "file-1", issued_by_name: "Bea Manager", snapshot: { name: "Maria Santos", position: "Cashier", startDate: "2026-06-01", endDate: null, monthlyPay: null, issuedOn: "2026-12-01" } });
  const [mail] = await emails();
  expect(mail.payload.to).toBe("maria@example.test");
  expect(mail.payload.body).toContain("expires in 7 days");
  expect(mail.payload.body).not.toMatch(/19,?000|Better opportunity/);
  const link = (await db.query<{ token_hash: string; kind: string; expires_at: string }>(`SELECT token_hash, kind, expires_at::text FROM hrms_coe_links`)).rows[0];
  expect(link.kind).toBe("issued");
  expect(link.token_hash).not.toContain(tokenIn(mail.payload.body));
  expect(new Date(link.expires_at).toISOString()).toBe("2026-12-08T02:00:00.000Z");
});

it("with compensation adds the monthly pay, and is refused without the permission to view pay", async () => {
  expect(await refused(certificates(handle).issue(1, "with"))).toBe("validation");
  expect(await rows("hrms_coe")).toEqual([]);
  await certificates().issue(1, "with");
  expect(pdfText()).toContain("PHP 19,000");
  expect((await rows("hrms_coe"))[0]).toMatchObject({ with_compensation: true, snapshot: expect.objectContaining({ monthlyPay: 19000 }) });
  expect((await certificates(handle).list(1))[0].snapshot).not.toHaveProperty("monthlyPay");
  expect((await certificates().list(1))[0].snapshot).toMatchObject({ monthlyPay: 19000 });
  expect((await certificates(handle).dialog(1))).not.toHaveProperty("monthlyPay");
});

it("a Resigned employee needs a resignation letter on record; with one, the period ends on the last working day and the reason never appears", async () => {
  await db.exec(`UPDATE hrms_employees SET status = 'Resigned'`);
  expect(await refused(certificates().issue(1, "without"))).toBe("validation");
  expect(files.requestUpload).not.toHaveBeenCalled();
  await db.exec(`UPDATE hrms_employees SET status = 'Regular'`);
  await resign();
  await certificates().issue(1, "without");
  expect((await rows("hrms_coe"))[0].snapshot).toMatchObject({ endDate: "2026-12-31" });
  expect(pdfText()).toContain("31 December 2026");
  expect(pdfText()).not.toContain("Better opportunity");
  expect(JSON.stringify(await events())).not.toContain("Better opportunity");
});

it("opens from the secure link until it expires, and unknown links open nothing", async () => {
  await certificates().issue(1, "without");
  const token = tokenIn((await emails())[0].payload.body);
  const open = (when: string, value = token) => openCoe(value, db, files, () => new Date(when));
  const good = await open("2026-12-07T00:00:00Z");
  expect([good.status, good.headers.get("location")]).toEqual([307, "https://files.test/file-1"]);
  expect((await open("2026-12-08T02:00:00Z")).status).toBe(410);
  expect((await open("2026-12-01T03:00:00Z", "x".repeat(43))).status).toBe(404);
  expect((await open("2026-12-01T03:00:00Z", "short")).status).toBe(404);
});

it("resend makes a new link for the same certificate; the old link keeps its own expiry", async () => {
  const id = await certificates().issue(1, "without");
  at = "2026-12-05T02:00:00Z";
  await certificates().resend(1, id);
  expect(await rows("hrms_coe")).toHaveLength(1);
  const mails = await emails();
  expect(mails).toHaveLength(2);
  const [oldToken, newToken] = mails.map((m) => tokenIn(m.payload.body));
  expect(oldToken).not.toBe(newToken);
  const open = (token: string, when: string) => openCoe(token, db, files, () => new Date(when)).then((r) => r.status);
  expect(await open(oldToken, "2026-12-08T03:00:00Z")).toBe(410); // the first link ended on 8 Dec
  expect(await open(newToken, "2026-12-08T03:00:00Z")).toBe(307); // the new one lasts until 12 Dec
  expect(await open(newToken, "2026-12-12T03:00:00Z")).toBe(410);
  expect((await certificates().list(1))[0]).toMatchObject({ id, links: 2 });
  expect(await refused(certificates().resend(1, 999))).toBe("not-found");
});

it("issuing again creates a new, separate certificate with its own file and link", async () => {
  const first = await certificates().issue(1, "without");
  const second = await certificates().issue(1, "with");
  expect(second).not.toBe(first);
  expect((await rows("hrms_coe")).map((r) => r.file_id)).toEqual(["file-1", "file-2"]);
  expect(await rows("hrms_coe_links")).toHaveLength(2);
  expect((await certificates().list(1)).map((c) => c.id)).toEqual([second, first]);
});

it("logs every issue and resend in the Employee's trail and as Audit events with ids and a flag only", async () => {
  const id = await certificates().issue(1, "with");
  await certificates().resend(1, id);
  const trail = (await db.query<{ field: string; actor_name: string; new_value: any }>(`SELECT field, actor_name, new_value FROM hrms_employee_audit WHERE field = 'certificateOfEmployment' ORDER BY id`)).rows; // eslint-disable-line @typescript-eslint/no-explicit-any
  expect(trail).toEqual([{ field: "certificateOfEmployment", actor_name: "Bea Manager", new_value: { event: "issued", withCompensation: true } }, { field: "certificateOfEmployment", actor_name: "Bea Manager", new_value: { event: "resent" } }]);
  const sent = await events();
  expect(sent).toMatchObject([
    { source: "HRMS", module: "Employee Information", action: "certificate_of_employment.issued", actor: { id: "u-bea" }, target: { type: "employee", id: "1" }, metadata: { employee_id: 1, coe_id: id, with_compensation: true } },
    { action: "certificate_of_employment.resent", metadata: { employee_id: 1, coe_id: id } },
  ]);
  const text = JSON.stringify(sent);
  expect(text).not.toMatch(/Maria|19000|19,000|maria|Cashier|certificate-of-employment|file-1|token/i);
  const { FORBIDDEN_LEAVING_METADATA } = await import("@/lib/audit-catalog");
  for (const event of sent) expect(Object.keys(event.metadata).filter((key) => FORBIDDEN_LEAVING_METADATA.test(key))).toEqual([]);
});

it("delivers the link email through the shared outbox", async () => {
  vi.stubEnv("API_GATEWAY_URL", "https://gateway.test");
  vi.stubEnv("API_GATEWAY_KEY", "key");
  const sent: { to: string }[] = [];
  const viaPortal = portalFetch(portal);
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    if (!String(url).startsWith("https://gateway.test/notifications")) return viaPortal(url as never, init);
    sent.push(JSON.parse(init.body as string));
    return new Response("{}", { status: 200 });
  }));
  await certificates().issue(1, "without");
  await deliverOfferEmails(db);
  expect(sent.map((m) => m.to)).toEqual(["maria@example.test"]);
  expect((await db.query<{ detail: string }>(`SELECT detail FROM hrms_offer_activity WHERE kind = 'email-sent'`)).rows[0].detail).toBe("Certificate of employment email sent");
});

it("refuses Staff without Employee Information, an Onboarding employee and a bad id, and changes nothing", async () => {
  expect(await refused(certificates(outsider).issue(1, "without"))).toBe("denied");
  expect(await refused(certificates(undefined).issue(1, "without"))).toBe("invalid");
  expect(await refused(certificates().issue(0, "without"))).toBe("validation");
  expect(await refused(certificates().issue(99, "without"))).toBe("not-found");
  expect(await refused(certificates().issue(1, "everything" as never))).toBe("validation");
  await db.exec(`UPDATE hrms_employees SET status = 'Onboarding'`);
  expect(await refused(certificates().issue(1, "without"))).toBe("validation");
  expect(await rows("hrms_coe")).toEqual([]);
  expect(await rows("hrms_offer_emails")).toEqual([]);
});
