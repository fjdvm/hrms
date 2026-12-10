import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { StartDateError, employeeStartDateFor, type StartDateFiles } from "@/lib/employee-start-date";
import { activateDue } from "@/lib/employee-activation";
import { deliverOfferEmails } from "@/lib/offer-emails";
import { employeesFor } from "@/lib/employees";
import { performanceFor } from "@/lib/performance";
import { UploadRefused, refusalFor, scannerBusyMessage } from "@/lib/upload-rejection";
import { FAKE_PORTAL_URL, FAKE_SECRET, FAKE_SYSTEM, FakePortal, portalFetch } from "./fake-portal";
import { cashierPosition } from "./cashier-fixture";

let db: PGlite;
let portal: FakePortal;
let handle: string;
let files: StartDateFiles & { requestUpload: ReturnType<typeof vi.fn>; confirm: ReturnType<typeof vi.fn>; viewUrl: ReturnType<typeof vi.fn> };
let counter = 0;
// 10 Nov 2026, 10:00 in Manila: the Employee is Onboarding and starts on 20 Nov.
const clock = () => new Date("2026-11-10T02:00:00Z");
const staff = { id: "u-ada", name: "Ada Okafor", username: "ada", email: "ada@example.test", role: "HR Officer" };
const startDates = (session: string | undefined = handle) => employeeStartDateFor(session, db, files, clock);
const pdf = (over: Record<string, unknown> = {}) => ({ filename: "Letter from training.pdf", contentType: "application/pdf", size: 1200, ...over });
const change = (over: Record<string, unknown> = {}, session: string | undefined = handle) =>
  startDates(session).change(1, { newStartDate: "2026-11-27", remark: "Training batch moved.", emailApplicant: true, ...over } as never);
const refused = async (run: Promise<unknown>) => run.then(() => "changed", (error) => (error instanceof StartDateError ? error.reason : error));
const employee = async () => (await db.query<{ start_date: string; probation_end_date: string | null; status: string }>(
  `SELECT start_date::text, probation_end_date::text, status FROM hrms_employees WHERE id = 1`)).rows[0];
const rows = async (table: string) => (await db.query<Record<string, any>>(`SELECT * FROM ${table} ORDER BY 1`)).rows; // eslint-disable-line @typescript-eslint/no-explicit-any
const events = async () => (await db.query<{ payload: Record<string, any> }>(`SELECT payload FROM hrms_audit_outbox ORDER BY id`)).rows.map((row) => row.payload); // eslint-disable-line @typescript-eslint/no-explicit-any
const trail = async () => (await db.query<{ kind: string; field: string; old_value: unknown; new_value: unknown; actor_name: string }>(
  `SELECT kind, field, old_value, new_value, actor_name FROM hrms_employee_audit WHERE field IN ('startDate','probationEndDate') ORDER BY id, field`)).rows;
const neededFrom = async () => (await db.query<{ d: string }>(`SELECT access_needed_from::text AS d FROM hrms_account_requests WHERE employee_id = 1`)).rows[0].d;

beforeEach(async () => {
  counter = 0;
  files = {
    requestUpload: vi.fn(async () => ({ fileId: `proof-${++counter}`, uploadUrl: "https://upload.test/put" })),
    confirm: vi.fn(async () => {}),
    viewUrl: vi.fn(async (fileId: string) => `https://files.test/${fileId}`),
  } as never;
  db = new PGlite();
  for (const fixture of ["careers-job-postings.sql", "careers-applications.sql"]) await db.exec(await readFile(new URL(`./fixtures/${fixture}`, import.meta.url), "utf8"));
  await db.exec(`CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text NOT NULL, email text NOT NULL UNIQUE)`);
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter((n) => n.endsWith(".sql")).sort()) await db.exec(await readFile(new URL(name, directory), "utf8"));
  // Performance evaluates Cashiers only: make the test Employees' position one.
  await cashierPosition(db, "Cashier");
  await db.exec(`CREATE SCHEMA neon_auth; CREATE TABLE neon_auth."user" (id text PRIMARY KEY);`);
  portal = new FakePortal();
  handle = portal.signIn(staff, ["Employee Information", "Performance"]);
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
  await db.exec(`INSERT INTO hrms_account_requests (employee_id,status,work_email,portal_role,access_needed_from,personal_email,requester_id,requester_name)
    VALUES (1,'requested','maria@brenraphaels.ph','HR Officer','2026-11-20','maria@example.test','user-9','Ada Manager')`);
});
afterEach(async () => { await db.close(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("moves the start date and the probation end by the same days, in one go, with history, an audit trail, an Audit event and an email", async () => {
  await change();
  expect(await employee()).toEqual({ start_date: "2026-11-27", probation_end_date: "2027-05-27", status: "Onboarding" });
  expect(await rows("hrms_employee_start_date_changes")).toMatchObject([{ employee_id: 1, previous_start_date: expect.anything(), remark: "Training batch moved.", proof_file_id: null, actor_id: "u-ada", actor_name: "Ada Okafor", email_applicant: true }]);
  expect(await trail()).toEqual([
    { kind: "edit", field: "startDate", old_value: "2026-11-20", new_value: "2026-11-27", actor_name: "Ada Okafor" },
    { kind: "edit", field: "probationEndDate", old_value: "2027-05-20", new_value: "2027-05-27", actor_name: "Ada Okafor" },
  ]);
  expect(await events()).toMatchObject([{ source: "HRMS", module: "Employee Information", action: "employee.start_date_changed", actor: { id: "u-ada" },
    target: { type: "employee", id: "1" }, metadata: { employee_id: 1, days_moved: 7, probation_shifted: true, proof_attached: false, applicant_emailed: true } }]);
  const email = (await rows("hrms_offer_emails"))[0];
  expect(email.id).toMatch(/^offer\.startdate:1:/);
  expect(email.payload).toMatchObject({ to: "maria@example.test", app: "careers", title: "Your Cashier start date has changed" });
  expect(email.payload.body).toContain("27 Nov 2026");
});

it("keeps the remark, names, files and dates out of every Audit event", async () => {
  const requested = await startDates().requestProof(1, pdf());
  await change({ proofFileId: requested.fileId });
  const text = JSON.stringify(await events());
  for (const secret of ["Training batch", "Letter from training", "maria@example.test", "2026-11-27", "proof-1"]) expect(text).not.toContain(secret);
});

it("moves the probation end earlier, and leaves no probation as none", async () => {
  await change({ newStartDate: "2026-11-12" });
  expect((await employee()).probation_end_date).toBe("2027-05-12");
  await db.exec(`UPDATE hrms_employees SET probation_end_date = NULL`);
  await change({ newStartDate: "2026-11-13" });
  expect((await employee()).probation_end_date).toBeNull();
});

it("has no limit on the number of changes, and lists them newest first with the original date from the accepted offer last", async () => {
  await change({ newStartDate: "2026-11-27", remark: "One" });
  await change({ newStartDate: "2026-12-04", remark: "Two" });
  await change({ newStartDate: "2026-11-22", remark: "Three" });
  const history = await startDates().history(1);
  expect(history.map((entry) => [entry.startDate, entry.remark, entry.current, entry.original])).toEqual([
    ["2026-11-22", "Three", true, false], ["2026-12-04", "Two", false, false], ["2026-11-27", "One", false, false], ["2026-11-20", "", false, true]]);
  expect(history[0]).toMatchObject({ previousStartDate: "2026-12-04", probationEnd: "2027-05-22", actorName: "Ada Okafor" });
  expect(history[3]).toMatchObject({ actorName: "System", occurredAt: expect.stringContaining("2026-10-29") });
  expect((await employeesFor(handle, db, undefined, clock).read(1)).employment.startDateChanges).toBe(3);
});

it("shows only the original date before any change", async () => {
  expect(await startDates().history(1)).toMatchObject([{ startDate: "2026-11-20", original: true, current: true }]);
});

it("is refused once the Employee is no longer Onboarding, and changes nothing", async () => {
  await db.exec(`UPDATE hrms_employees SET status = 'Probationary'`);
  expect(await refused(change())).toBe("locked");
  expect(await refused(startDates().requestProof(1, pdf()))).toBe("locked");
  expect(await employee()).toEqual({ start_date: "2026-11-20", probation_end_date: "2027-05-20", status: "Probationary" });
  for (const table of ["hrms_employee_start_date_changes", "hrms_offer_emails", "hrms_audit_outbox", "hrms_start_date_proofs"]) expect(await rows(table)).toEqual([]);
});

it("changes everything or nothing: a failure while queuing the email leaves the start date, history, trail and event untouched", async () => {
  await db.exec(`CREATE FUNCTION refuse_email() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'email outbox down'; END $$;
    CREATE TRIGGER refuse_email BEFORE INSERT ON hrms_offer_emails FOR EACH ROW EXECUTE FUNCTION refuse_email()`);
  await expect(change()).rejects.toThrow(/email outbox down/);
  expect(await employee()).toEqual({ start_date: "2026-11-20", probation_end_date: "2027-05-20", status: "Onboarding" });
  for (const table of ["hrms_employee_start_date_changes", "hrms_audit_outbox"]) expect(await rows(table)).toEqual([]);
  expect(await trail()).toEqual([]);
});

it("queues no email when the toggle is off", async () => {
  await change({ emailApplicant: false });
  expect(await rows("hrms_offer_emails")).toEqual([]);
  expect((await events())[0].metadata.applicant_emailed).toBe(false);
});

it("sends the queued email through the gateway", async () => {
  await change();
  vi.stubEnv("API_GATEWAY_URL", "https://gateway.test");
  vi.stubEnv("API_GATEWAY_KEY", "key");
  const sent: { body: string; key: string }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => { sent.push({ body: String(init.body), key: (init.headers as Record<string, string>)["idempotency-key"] }); return new Response("{}"); }));
  await deliverOfferEmails(db as never);
  expect(sent).toHaveLength(1);
  expect(sent[0].key).toMatch(/^offer\.startdate:1:/);
  expect(JSON.parse(sent[0].body)).toMatchObject({ to: "maria@example.test", app: "careers" });
});

it("leaves an open Account request with its \"needed from\" date, and its request untouched", async () => {
  await change();
  expect(await neededFrom()).toBe("2026-11-20");
  expect((await rows("hrms_account_requests"))[0]).toMatchObject({ status: "requested", work_email: "maria@brenraphaels.ph" });
});

it("attaches a proof in two steps, opens it through the viewer and records the view", async () => {
  const requested = await startDates().requestProof(1, pdf());
  expect(await rows("hrms_start_date_proofs")).toMatchObject([{ file_id: requested.fileId, status: "Pending", uploaded_by: "ada" }]);
  await change({ proofFileId: requested.fileId });
  expect(files.confirm).toHaveBeenCalledWith(requested.fileId);
  expect(await rows("hrms_start_date_proofs")).toMatchObject([{ status: "Active" }]);
  const [entry] = await startDates().history(1);
  expect(entry).toMatchObject({ proofFileName: "Letter from training.pdf", proofUrl: expect.stringMatching(/^\/api\/employees\/1\/start-date\/\d+\/proof$/) });
  const response = await startDates().viewProof(1, Number(entry.id));
  expect([response.status, response.headers.get("Location")]).toEqual([307, `https://files.test/${requested.fileId}`]);
  expect((await db.query(`SELECT 1 FROM hrms_employee_audit WHERE kind = 'reveal' AND field = 'startDateProof'`)).rows).toHaveLength(1);
});

it("refuses a proof that is not this Staff member's Pending upload, and a file that is too big or the wrong kind", async () => {
  const requested = await startDates().requestProof(1, pdf());
  const other = portal.signIn({ ...staff, id: "u-bo", username: "bo", name: "Bo Reyes" }, ["Employee Information"]);
  expect(await refused(change({ proofFileId: requested.fileId }, other))).toBe("proof");
  expect(await refused(change({ proofFileId: "never-uploaded" }))).toBe("proof");
  await change({ proofFileId: requested.fileId });
  expect(await refused(change({ newStartDate: "2026-12-01", proofFileId: requested.fileId }))).toBe("proof");
  expect(await refused(startDates().requestProof(1, pdf({ size: 11 * 1024 * 1024 })))).toBe("validation");
  expect(await refused(startDates().requestProof(1, pdf({ contentType: "text/html" })))).toBe("validation");
});

it("refuses a past or unchanged date, a missing remark, an unknown Employee and a Staff member without Employee Information", async () => {
  expect(await refused(change({ newStartDate: "2026-11-09" }))).toBe("validation");
  expect(await refused(change({ newStartDate: "2026-11-20" }))).toBe("validation");
  expect(await refused(change({ remark: " " }))).toBe("validation");
  expect(await refused(startDates().change(99, { newStartDate: "2026-11-27", remark: "x", emailApplicant: false }))).toBe("not-found");
  const blocked = portal.signIn({ ...staff, id: "u-cy", username: "cy" }, ["Performance"]);
  expect(await refused(change({}, blocked))).toBe("denied");
  expect(await refused(startDates(blocked).history(1))).toBe("denied");
  expect(await refused(change({}, "not-a-session"))).toBe("invalid");
  expect(await employee()).toMatchObject({ start_date: "2026-11-20" });
});

it("moves when the nightly activation starts the Employee: not on the old date, on the new one", async () => {
  await db.exec(`UPDATE hrms_employees SET no_account_needed_at = now(), no_account_needed_by = 'u-ada'`);
  await change({ newStartDate: "2026-11-27" });
  expect(await activateDue(db as never, () => new Date("2026-11-20T02:00:00Z"))).toBe(0);
  expect((await employee()).status).toBe("Onboarding");
  expect(await activateDue(db as never, () => new Date("2026-11-27T02:00:00Z"))).toBe(1);
  expect((await employee()).status).toBe("Probationary");
});

it("puts the Employee on the Performance roster by the new start date", async () => {
  await db.exec(`UPDATE hrms_employees SET status = 'Onboarding'`);
  const performance = () => performanceFor(handle, db as never, () => new Date("2026-12-01T02:00:00Z"));
  const november = await performance().openPeriod({ type: "Month", year: 2026, month: 11 });
  const december = await performance().openPeriod({ type: "Month", year: 2026, month: 12 });
  await change({ newStartDate: "2026-12-05" });
  await db.exec(`UPDATE hrms_employees SET status = 'Probationary'`);
  expect((await performance().roster(november.id)).rows.map((row) => row.employeeId)).toEqual([]);
  expect((await performance().roster(december.id)).rows.map((row) => row.employeeId)).toEqual([1]);
});

it("shows the plain message when file-storage refuses the proof, leaves the start date alone, and finishes on a retry", async () => {
  const requested = await startDates().requestProof(1, pdf());
  files.confirm.mockRejectedValueOnce(refusalFor(422, "encrypted-pdf"));
  expect(await change({ proofFileId: requested.fileId }).catch((e) => e)).toMatchObject({ reason: "unavailable", problem: refusalFor(422, "encrypted-pdf")!.message });
  expect((await employee()).start_date).toBe("2026-11-20");
  expect(await rows("hrms_employee_start_date_changes")).toEqual([]);
  files.confirm.mockRejectedValueOnce(new UploadRefused(scannerBusyMessage, true));
  expect(await change({ proofFileId: requested.fileId }).catch((e) => e)).toMatchObject({ reason: "unavailable", problem: scannerBusyMessage });
  await change({ proofFileId: requested.fileId });
  expect((await employee()).start_date).toBe("2026-11-27");
});
