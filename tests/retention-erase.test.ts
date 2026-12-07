import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { EraseError, retentionErasureFor, retryPendingCareersErasures } from "@/lib/retention/erase";
import { HoldError, retentionHoldsFor } from "@/lib/retention/holds";
import { eraseProblem, keptUntil } from "@/lib/retention/erase-terms";
import type { CareersErase, CareersOutcome } from "@/lib/retention/careers-erase";
import { careersAccountErase } from "@/lib/retention/careers-erase";
import { FAKE_PORTAL_URL, FAKE_SECRET, FAKE_SYSTEM, FakePortal, portalFetch } from "./fake-portal";

let db: PGlite;
let portal: FakePortal;
let deleted: string[];
let failing: Set<string>;
let careersCalls: string[];
let careersAnswer: CareersOutcome;
let admin: string;
let manager: string;
let officer: string;
const at = "2026-12-07T02:00:00Z"; // 7 Dec 2026, 10:00 in Manila
const person = { id: "u-ada", name: "Ada Okafor", username: "ada", email: "ada@example.test" };
const careers: CareersErase = async (id) => { careersCalls.push(id); return careersAnswer; };
const erasure = (handle: string | null = admin) => retentionErasureFor(handle ?? undefined, db, () => new Date(at), async (id) => { if (failing.has(id)) return false; deleted.push(id); return true; }, careers);
const input = { requestedBy: "subject", receivedOn: "2026-12-05", confirmed: true, remark: "Checked the ID card" };
const refused = async (run: Promise<unknown>) => run.then(() => "ok", (error) => (error instanceof EraseError ? error.reason : error));
const q = async <T = Record<string, any>>(sql: string, values: unknown[] = []) => (await db.query<T>(sql, values)).rows; // eslint-disable-line @typescript-eslint/no-explicit-any
const events = async () => (await q<{ payload: Record<string, any> }>(`SELECT payload FROM hrms_audit_outbox WHERE payload->>'action' LIKE 'data_erasure%' ORDER BY id`)).map((row) => row.payload); // eslint-disable-line @typescript-eslint/no-explicit-any

beforeEach(async () => {
  deleted = []; failing = new Set(); careersCalls = []; careersAnswer = "removed";
  db = new PGlite();
  for (const fixture of ["careers-job-postings.sql", "careers-applications.sql"]) await db.exec(await readFile(new URL(`./fixtures/${fixture}`, import.meta.url), "utf8"));
  await db.exec(`CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text NOT NULL, email text NOT NULL UNIQUE);
    CREATE TABLE applicant_documents (id integer PRIMARY KEY, applicant_id text, content_type text, file_id text, created_at timestamptz)`);
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter((n) => n.endsWith(".sql")).sort()) await db.exec(await readFile(new URL(name, directory), "utf8"));
  await db.exec(`CREATE SCHEMA neon_auth; CREATE TABLE neon_auth."user" (id text PRIMARY KEY);`);
  portal = new FakePortal();
  admin = portal.signIn({ ...person, role: "Admin" }, ["Employee Information", "Applications"]);
  manager = portal.signIn({ ...person, id: "u-hm", username: "hm", name: "Hana Manager", role: "HRMS Manager" }, ["Employee Information", "Applications"]);
  officer = portal.signIn({ ...person, id: "u-bea", username: "bea", name: "Bea Officer", role: "HR Officer" }, ["Employee Information", "Applications"]);
  vi.stubGlobal("fetch", portalFetch(portal));
  vi.stubEnv("PORTAL_URL", FAKE_PORTAL_URL);
  vi.stubEnv("PORTAL_SYSTEM_NAME", FAKE_SYSTEM);
  vi.stubEnv("PORTAL_SYSTEM_SECRET", FAKE_SECRET);
  vi.stubEnv("HRMS_DEV_BYPASS", "");
  await db.exec(`INSERT INTO job_postings (id,title,department,description,requirements,employment_type,location,required_documents,screening_criteria,status)
    VALUES ('posting-1','Cashier','Retail','','','Full time','Cainta branch','[]','[]','open'), ('posting-2','Cook','Retail','','','Full time','Cainta branch','[]','[]','open');
    INSERT INTO applicant_profiles VALUES ('person-1','Maria Santos','maria@example.test'), ('person-2','Ben Reyes','ben@example.test');
    INSERT INTO applications (applicant_id,job_posting_id,reference_number,status,profile_snapshot,documents_snapshot,consented_at,updated_at)
    VALUES ('person-1','posting-1','REF-1','Offer','{"fullName":"Maria Santos","email":"maria@example.test","expectedSalary":18000}'::jsonb,'[]'::jsonb,now(),now()),
           ('person-2','posting-2','REF-2','Rejected','{"fullName":"Ben Reyes","email":"ben@example.test","expectedSalary":16000}'::jsonb,'[]'::jsonb,now(),now())`);
  const applicationId = (await q<{ id: number }>(`SELECT id FROM applications WHERE reference_number = 'REF-1'`))[0].id;
  await db.query(`INSERT INTO hrms_offers (application_id,status,monthly_salary,start_date,employment_type,schedule,probation,reports_to,branch,created_by_name,replied_at)
    VALUES ($1,'Accepted',19000,'2026-11-20','Full-time','Mon-Fri','6 months','Liza','Cainta','Ada','2026-10-29 03:00:00+00')`, [applicationId]);
  await db.query(`INSERT INTO hrms_employees (employee_number,offer_id,application_id,full_name,email,position,branch,start_date,monthly_salary,employment_type,schedule,probation,reports_to,hired_by_name,probation_end_date,mobile,home_address)
    VALUES ('BR-EMP-0001',1,$1,'Maria Santos','maria@example.test','Cashier','Cainta','2026-11-20',19000,'Full-time','Mon-Fri','6 months','Liza','Ada','2027-05-20','09171234567','12 Rizal St')`, [applicationId]);
});
afterEach(async () => { await db.close(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const separate = async () => {
  await db.query(`UPDATE hrms_employees SET status = 'Resigned' WHERE id = 1`);
  await db.query(`INSERT INTO hrms_employee_documents (employee_id, document_type, source, file_id, file_name) VALUES (1, 'nbi', 'upload', 'nbi-file', 'nbi.pdf')`);
  await db.query(`INSERT INTO hrms_resignations (employee_id,status,received_on,last_working_day,letter_file_id,letter_file_name,reason,rehire_eligible,rehire_remark,email_employee,recorded_by_id,recorded_by_name)
    VALUES (1,'Completed','2026-10-01','2026-10-31','letter-1','letter.pdf','Moving to Cebu',true,'Good standing',false,'u1','Ada')`);
};
const applicantId = async () => (await q<{ id: number }>(`SELECT id FROM applications WHERE reference_number = 'REF-2'`))[0].id;

it("erases a separated Employee now, with the same routine as the retention jobs: files gone, personal fields removed, minimal record kept", async () => {
  await separate();
  const result = await erasure().erase("employee", "1", input);

  expect(result).toMatchObject({ kind: "employee", careersAccount: "none", keptUntil: "2031-10-31", erasedByName: "Ada Okafor", erasedOn: "2026-12-07" });
  expect(result.filesDeleted).toBeGreaterThanOrEqual(2);
  expect(deleted).toEqual(expect.arrayContaining(["nbi-file", "letter-1"]));
  const [row] = await q(`SELECT full_name, email, mobile, home_address, position, start_date::text FROM hrms_employees WHERE id = 1`);
  expect(row).toMatchObject({ full_name: "Maria Santos", email: "[removed]", mobile: "[removed]", position: "Cashier", start_date: "2026-11-20" });
  expect(await q(`SELECT rehire_eligible, reason FROM hrms_resignations`)).toEqual([{ rehire_eligible: true, reason: "[removed]" }]);
  expect(careersCalls).toEqual([]);
});

it("records the erasure with who asked, the remark for HR only, and one Audit Event with counts and no remark or personal data", async () => {
  await separate();
  await erasure().erase("employee", "1", input);
  const [saved] = await q(`SELECT subject_kind, subject_id, requested_by, received_on::text, remark, erased_by_name, careers_account FROM hrms_data_erasures`);
  expect(saved).toEqual({ subject_kind: "employee", subject_id: "1", requested_by: "subject", received_on: "2026-12-05", remark: "Checked the ID card", erased_by_name: "Ada Okafor", careers_account: "none" });
  const sent = await events();
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ source: "HRMS", module: "Employee Information", action: "data_erasure.completed", actor: { id: "u-ada", display_name: "Ada Okafor" }, target: { type: "employee", id: "1" },
    metadata: { subject_kind: "employee", subject_id: "1", requested_by: "subject", received_on: "2026-12-05", anonymized_count: 1, careers_account: "none" } });
  const text = JSON.stringify(sent);
  for (const secret of ["Checked", "ID card", "Maria", "maria@example.test", "nbi.pdf", "Cebu"]) expect(text).not.toContain(secret);
});

it("lets Super Admin, HRMS Manager and Admin erase and refuses every other role, and a Staff member without the Module", async () => {
  await separate();
  expect(await refused(erasure(officer).erase("employee", "1", input))).toBe("role");
  expect(await refused(erasure(null).erase("employee", "1", input))).toBe("invalid");
  const noModule = portal.signIn({ ...person, id: "u-x", username: "x", name: "X", role: "Admin" }, ["Performance"]);
  expect(await refused(erasure(noModule).erase("employee", "1", input))).toBe("denied");
  expect(await q(`SELECT 1 FROM hrms_data_erasures`)).toEqual([]);
  expect(deleted).toEqual([]);
  expect(await refused(erasure(manager).erase("employee", "1", input))).toBe("ok");
});

it("refuses an active Employee, a record under a hold, a repeat and an unknown record, changing nothing", async () => {
  expect(await refused(erasure().erase("employee", "1", input))).toBe("active");
  expect(await refused(erasure().erase("employee", "999", input))).toBe("not-found");
  await separate();
  await retentionHoldsFor(admin, db, () => new Date(at)).place("employee", "1", { reason: "Labour case" });
  expect(await refused(erasure().erase("employee", "1", input))).toBe("held");
  expect(deleted).toEqual([]);
  expect((await q(`SELECT email FROM hrms_employees WHERE id = 1`))[0].email).toBe("maria@example.test");
  await retentionHoldsFor(admin, db, () => new Date(at)).lift("employee", "1");
  expect(await refused(erasure().erase("employee", "1", input))).toBe("ok");
  expect(await refused(erasure().erase("employee", "1", input))).toBe("nothing-left");
  expect(await q(`SELECT 1 FROM hrms_data_erasures`)).toHaveLength(1);
});

it("leaves the record whole and saves nothing when a file cannot be deleted", async () => {
  await separate();
  failing.add("nbi-file");
  expect(await refused(erasure().erase("employee", "1", input))).toBe("failed");
  expect((await q(`SELECT email FROM hrms_employees WHERE id = 1`))[0].email).toBe("maria@example.test");
  expect(await q(`SELECT 1 FROM hrms_data_erasures`)).toEqual([]);
  failing.clear();
  expect(await refused(erasure().erase("employee", "1", input))).toBe("ok");
});

it("erases a Rejected Applicant, retires the Application, and has Careers delete the account", async () => {
  const id = String(await applicantId());
  await db.query(`UPDATE applications SET status = 'Rejected' WHERE id = $1`, [id]);
  const result = await erasure().erase("applicant", id, { ...input, requestedBy: "representative" });
  expect(result).toMatchObject({ kind: "applicant", careersAccount: "removed", keptUntil: null });
  expect(careersCalls).toEqual(["person-2"]);
  const [application] = await q(`SELECT profile_snapshot FROM applications WHERE id = $1`, [id]);
  expect(application.profile_snapshot).toMatchObject({ fullName: "[removed]", email: "[removed]", expectedSalary: 16000 });
  expect((await events())[0].metadata).toMatchObject({ subject_kind: "applicant", requested_by: "representative", careers_account: "removed" });
});

it("refuses an Applicant who is still active or on hold, and keeps the Careers account when held", async () => {
  const active = String((await q<{ id: number }>(`SELECT id FROM applications WHERE reference_number = 'REF-1'`))[0].id);
  expect(await refused(erasure().erase("applicant", active, input))).toBe("active");
  const id = String(await applicantId());
  await retentionHoldsFor(admin, db, () => new Date(at)).place("applicant", id, { reason: "Dispute" });
  expect(await refused(erasure().erase("applicant", id, input))).toBe("held");
  expect(careersCalls).toEqual([]);
});

it("saves a pending Careers account when Careers cannot be reached, and the nightly retry removes it and records that", async () => {
  const id = String(await applicantId());
  careersAnswer = "pending";
  const result = await erasure().erase("applicant", id, input);
  expect(result.careersAccount).toBe("pending");
  expect((await q(`SELECT careers_account, careers_applicant_id FROM hrms_data_erasures`))[0]).toEqual({ careers_account: "pending", careers_applicant_id: "person-2" });
  expect((await events())[0].metadata.careers_account).toBe("pending");

  expect(await retryPendingCareersErasures(db, async () => "pending")).toBe(0);
  expect(await retryPendingCareersErasures(db, async () => "removed")).toBe(1);
  expect((await q(`SELECT careers_account, careers_removed_at IS NOT NULL AS done FROM hrms_data_erasures`))[0]).toEqual({ careers_account: "removed", done: true });
  expect((await events()).map((event) => event.action)).toEqual(["data_erasure.completed", "data_erasure.careers_account_removed"]);
  expect((await events())[1]).toMatchObject({ actor: { type: "system" }, metadata: { subject_kind: "applicant", subject_id: id } });
  expect(await retryPendingCareersErasures(db, async () => "removed")).toBe(0);
});

it("offers Erase only when it can run, with the reason when it cannot, and never throws for a refusal", async () => {
  expect(await erasure().offer("employee", "1")).toEqual({ ok: false, hint: expect.stringContaining("Only after the record has ended") });
  await separate();
  expect(await erasure(officer).offer("employee", "1")).toEqual({ ok: false, hint: "Only Super Admin, HRMS Manager and Admin can erase." });
  const offer = await erasure().offer("employee", "1");
  expect(offer).toMatchObject({ ok: true, note: expect.stringContaining("until 31 Oct 2031") });
  await erasure().erase("employee", "1", input);
  expect(await erasure().offer("employee", "1")).toEqual({ ok: false, hint: "Personal data was already erased." });
  expect(await erasure(null).offer("employee", "1")).toMatchObject({ ok: false });
});

it("validates who asked, the date received, the identity check and the remark", () => {
  const ok = { requestedBy: "authority", receivedOn: "2026-12-07", confirmed: true };
  expect(eraseProblem(ok, "2026-12-07")).toEqual({ erase: { requestedBy: "authority", receivedOn: "2026-12-07", remark: null } });
  for (const bad of [{ requestedBy: "friend" }, { requestedBy: 3 }, { receivedOn: "2026-12-08" }, { receivedOn: "2026-02-30" }, { receivedOn: "" }, { confirmed: false }, { confirmed: "yes" }, { remark: "Call 09171234567" }, { remark: 5 }]) {
    expect("problem" in eraseProblem({ ...ok, ...bad }, "2026-12-07"), JSON.stringify(bad)).toBe(true);
  }
  expect(keptUntil("2026-10-31", 5)).toBe("2031-10-31");
  expect(keptUntil("2024-02-29", 5)).toBe("2029-02-28");
});

it("signs the Careers request with the shared secret, and reads a held, failed or unreachable Careers as not done", async () => {
  vi.stubEnv("CAREERS_URL", "https://careers.example.test");
  vi.stubEnv("HR_ATS_WEBHOOK_SECRET", "shared");
  const send = vi.fn().mockResolvedValueOnce(Response.json({ status: "erased" })).mockResolvedValueOnce(Response.json({ status: "held" }, { status: 409 }))
    .mockResolvedValueOnce(Response.json({ status: "pending" }, { status: 202 })).mockRejectedValueOnce(new Error("down"));
  vi.stubGlobal("fetch", send);
  expect(await careersAccountErase("person-2")).toBe("removed");
  const [url, init] = send.mock.calls[0];
  expect(String(url)).toBe("https://careers.example.test/api/hr-ats/accounts/erase");
  expect(init.body).toBe(JSON.stringify({ applicantId: "person-2" }));
  const { createHmac } = await import("node:crypto");
  expect(init.headers["X-HR-ATS-Signature"]).toBe(`sha256=${createHmac("sha256", "shared").update(init.body).digest("hex")}`);
  expect(await careersAccountErase("person-2")).toBe("held");
  expect(await careersAccountErase("person-2")).toBe("pending");
  expect(await careersAccountErase("person-2")).toBe("pending");
  vi.stubEnv("HR_ATS_WEBHOOK_SECRET", "");
  expect(await careersAccountErase("person-2")).toBe("pending");
  void HoldError;
});
