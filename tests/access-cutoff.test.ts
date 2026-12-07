import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { employeeResignationFor, type ResignationFiles } from "@/lib/employee-resignation";
import { employeesFor } from "@/lib/employees";
import { AccessCutOffError, employeeAccessCutoffFor } from "@/lib/employee-access-cutoff";
import { syncDueAccessCutoffs } from "@/lib/access-cutoff-sync";
import { accessCutoffsJob } from "@/lib/access-cutoff-job";
import { countPendingCutOffs, readPendingCutOff } from "@/lib/access-cutoff-read";
import { portalAccessCutOff } from "@/lib/portal/access-cutoff";
import { FAKE_PORTAL_URL, FAKE_SECRET, FAKE_SYSTEM, FakePortal, portalFetch } from "./fake-portal";

let db: PGlite;
let portal: FakePortal;
let handle: string;
let outsider: string;
let counter = 0;
let at = "2026-12-01T02:00:00Z"; // 1 Dec 2026, 10:00 in Manila
const clock = () => new Date(at);
const staff = { id: "u-ada", name: "Ada Okafor", username: "ada", email: "ada@example.test", role: "HR Officer" };
let files: ResignationFiles;
const resignations = () => employeeResignationFor(handle, db, files, clock);
const record = async (over: Record<string, unknown> = {}) => {
  const letter = await resignations().requestFile(1, "letter", { filename: "Resignation letter.pdf", contentType: "application/pdf", size: 1200 });
  return resignations().record(1, { letterFileId: letter.fileId, receivedOn: "2026-12-01", lastWorkingDay: "2026-12-31", reason: "Better opportunity", rehireEligible: true,
    emailEmployee: false, ...over } as never);
};
const editStatus = (status: string) => employeesFor(handle, db, {} as never, clock).editSection(1, "employment", { status });
const held = () => portal.cutOffs.held["maria@example.test"];
const queue = async () => (await db.query<Record<string, any>>(`SELECT * FROM hrms_access_cutoffs`)).rows[0]; // eslint-disable-line @typescript-eslint/no-explicit-any
const events = async () => (await db.query<{ payload: Record<string, any> }>(`SELECT payload FROM hrms_audit_outbox WHERE payload->>'action' LIKE 'access_cutoff.%' ORDER BY payload->>'action'`)).rows.map((row) => row.payload); // eslint-disable-line @typescript-eslint/no-explicit-any
const later = (minutes: number) => { at = new Date(Date.parse(at) + minutes * 60_000).toISOString(); };

beforeEach(async () => {
  at = "2026-12-01T02:00:00Z";
  counter = 0;
  files = {
    requestUpload: vi.fn(async () => ({ fileId: `file-${++counter}`, uploadUrl: "https://upload.test/put" })),
    confirm: vi.fn(async () => {}),
    viewUrl: vi.fn(async (fileId: string) => `https://files.test/${fileId}`),
  } as never;
  db = new PGlite();
  for (const fixture of ["careers-job-postings.sql", "careers-applications.sql"]) await db.exec(await readFile(new URL(`./fixtures/${fixture}`, import.meta.url), "utf8"));
  await db.exec(`CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text NOT NULL, email text NOT NULL UNIQUE)`);
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter((n) => n.endsWith(".sql")).sort()) await db.exec(await readFile(new URL(name, directory), "utf8"));
  await db.exec(`CREATE SCHEMA neon_auth; CREATE TABLE neon_auth."user" (id text PRIMARY KEY);`);
  portal = new FakePortal();
  portal.now = clock;
  portal.portalUserEmails = ["maria@example.test"];
  handle = portal.signIn(staff, ["Employee Information", "Performance"]);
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
});
afterEach(async () => { await db.close(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("asks the Portal to cut access at the end of the last working day, Manila time, and shows Access scheduled once it holds it", async () => {
  await record();
  expect(held()).toEqual({ reason: "Resigned", cutOffAt: "2026-12-31T16:00:00.000Z", requestedBy: "Ada Okafor" });
  expect(await queue()).toMatchObject({ action: "cut", reason: "Resigned", source: "resignation", no_account: false, attempts: 1, last_error: null });
  expect((await queue()).confirmed_at).not.toBeNull();
  expect((await db.query(`SELECT access_cutoff FROM hrms_resignations`)).rows).toEqual([{ access_cutoff: "Scheduled" }]);
  const sent = await events();
  expect(sent.map((event) => event.action)).toEqual(["access_cutoff.confirmed", "access_cutoff.requested"]);
  expect(JSON.stringify(sent)).not.toMatch(/Better opportunity|maria@|Maria/);
});

it("replaces the cut-off when the last working day changes, and withdraws it when the resignation is cancelled", async () => {
  await record();
  await resignations().changeLastDay(1, { lastWorkingDay: "2027-01-15" });
  expect(held().cutOffAt).toBe("2027-01-15T16:00:00.000Z");
  await resignations().cancel(1, { remark: "Asked to stay after a salary adjustment." });
  expect(held()).toBeUndefined();
  expect(portal.cutOffs.calls.map((call) => call.kind)).toEqual(["cut", "cut", "withdraw"]);
  expect(await queue()).toMatchObject({ action: "withdraw", source: "resignation" });
  expect((await queue()).confirmed_at).not.toBeNull();
  expect((await db.query(`SELECT access_cutoff FROM hrms_resignations`)).rows).toEqual([{ access_cutoff: "Withdrawn" }]);
});

it("finds the User by the Account request reference first", async () => {
  await db.query(`INSERT INTO hrms_account_requests (employee_id, status, work_email, portal_role, access_needed_from, personal_email, requester_id, requester_name)
    VALUES (1, 'account_created', 'maria@example.test', 'Cashier', '2026-11-20', 'maria@home.test', 'u-ada', 'Ada Okafor')`);
  await record();
  expect(portal.cutOffs.calls[0].body).toMatchObject({ reference: "RQ-0001", workEmail: "maria@example.test" });
});

it("records no account as nothing to cut, not as a failure", async () => {
  portal.portalUserEmails = [];
  await record();
  expect(await queue()).toMatchObject({ action: "cut", no_account: true, last_error: null });
  expect(await readPendingCutOff(db as never, 1)).toBeNull();
  expect(await countPendingCutOffs(db as never)).toBe(0);
  expect((await db.query(`SELECT access_cutoff FROM hrms_resignations`)).rows).toEqual([{ access_cutoff: null }]);
  expect((await events()).map((event) => [event.action, event.metadata.no_account])).toContainEqual(["access_cutoff.confirmed", true]);
});

it("cuts access at once for Terminated and AWOL, and withdraws it when the status is corrected", async () => {
  await editStatus("Terminated");
  expect(held()).toEqual({ reason: "Terminated", cutOffAt: new Date(at).toISOString(), requestedBy: "Ada Okafor" });
  await editStatus("Regular");
  expect(held()).toBeUndefined();
  await editStatus("AWOL");
  expect(held().reason).toBe("AWOL");
  expect((await events()).filter((event) => event.action === "access_cutoff.withdrawn")).toHaveLength(1);
  expect(await countPendingCutOffs(db as never)).toBe(0);
});

it("never blocks the resignation or the status change on a Portal failure, and shows the cut-off as pending", async () => {
  portal.cutOffs.failWith = 503;
  await record();
  await editStatus("Terminated");
  expect((await db.query(`SELECT status FROM hrms_employees`)).rows).toEqual([{ status: "Terminated" }]);
  expect((await db.query(`SELECT status FROM hrms_resignations`)).rows).toEqual([{ status: "Active" }]);
  expect(await readPendingCutOff(db as never, 1)).toMatchObject({ kind: "cut", attempts: 1, error: "unavailable" });
  expect(await countPendingCutOffs(db as never)).toBe(1);
  expect((await db.query(`SELECT access_cutoff FROM hrms_resignations`)).rows).toEqual([{ access_cutoff: null }]);
});

it("retries with backoff, and clears the notice when the Portal confirms", async () => {
  portal.cutOffs.failWith = 503;
  await editStatus("Terminated");
  expect(await syncDueAccessCutoffs(db as never, portalAccessCutOff, clock())).toMatchObject({ attempted: 0 });
  later(2);
  expect(await syncDueAccessCutoffs(db as never, portalAccessCutOff, clock())).toEqual({ attempted: 1, confirmed: 0, noAccount: 0, pending: 1 });
  expect((await queue()).attempts).toBe(2);
  later(1);
  expect(await syncDueAccessCutoffs(db as never, portalAccessCutOff, clock())).toMatchObject({ attempted: 0 });
  later(5);
  portal.cutOffs.failWith = null;
  expect(await syncDueAccessCutoffs(db as never, portalAccessCutOff, clock())).toEqual({ attempted: 1, confirmed: 1, noAccount: 0, pending: 0 });
  expect(await readPendingCutOff(db as never, 1)).toBeNull();
  expect(held().reason).toBe("Terminated");
  expect(await syncDueAccessCutoffs(db as never, portalAccessCutOff, clock())).toMatchObject({ attempted: 0 });
});

it("resends at once with Retry now, for Staff who hold Employee Information", async () => {
  portal.cutOffs.failWith = 503;
  await editStatus("AWOL");
  portal.cutOffs.failWith = null;
  const refused = employeeAccessCutoffFor(outsider, db as never, portalAccessCutOff, clock);
  await expect(refused.retryNow(1)).rejects.toBeInstanceOf(AccessCutOffError);
  expect(await employeeAccessCutoffFor(handle, db as never, portalAccessCutOff, clock).pending(1)).toMatchObject({ kind: "cut" });
  expect(await employeeAccessCutoffFor(handle, db as never, portalAccessCutOff, clock).retryNow(1)).toBe(true);
  expect(held().reason).toBe("AWOL");
  expect(await readPendingCutOff(db as never, 1)).toBeNull();
});

it("a newer request is not confirmed by the answer to an older one", async () => {
  portal.cutOffs.failWith = 503;
  await editStatus("Terminated");
  portal.cutOffs.failWith = null;
  portal.cutOffs.failWith = null;
  const original = portalAccessCutOff.cut;
  const slow = { ...portalAccessCutOff, cut: async (request: Parameters<typeof original>[0]) => { await editStatus("Regular"); return original(request); } };
  later(2);
  await syncDueAccessCutoffs(db as never, slow, clock());
  // The stale cut-off reached the Portal after the withdrawal, so HRMS sends the withdrawal again to restore the order.
  expect(held()).toBeDefined();
  expect(await queue()).toMatchObject({ action: "withdraw", confirmed_at: null });
  await syncDueAccessCutoffs(db as never, portalAccessCutOff, clock());
  expect(held()).toBeUndefined();
  expect((await queue()).confirmed_at).not.toBeNull();
});

it("runs the retry job only for the cron secret", async () => {
  vi.stubEnv("CRON_SECRET", "cron-secret");
  const job = accessCutoffsJob(db as never, portalAccessCutOff, clock);
  expect((await job(new Request("http://hrms.test/api/cron/access-cutoffs"))).status).toBe(401);
  portal.cutOffs.failWith = 503;
  await editStatus("Terminated");
  portal.cutOffs.failWith = null;
  later(2);
  const response = await job(new Request("http://hrms.test/api/cron/access-cutoffs", { headers: { authorization: "Bearer cron-secret" } }));
  expect([response.status, await response.json()]).toEqual([200, { ok: true, attempted: 1, confirmed: 1, noAccount: 0, pending: 0 }]);
});
