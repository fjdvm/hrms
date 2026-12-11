import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ResignationError, employeeResignationFor, type ResignationFiles } from "@/lib/employee-resignation";
import { employeeActivationJob } from "@/lib/employee-activation";
import { deliverOfferEmails } from "@/lib/offer-emails";
import { UploadRefused, refusalFor, scannerBusyMessage } from "@/lib/upload-rejection";
import { FAKE_PORTAL_URL, FAKE_SECRET, FAKE_SYSTEM, FakePortal, portalFetch } from "./fake-portal";

let db: PGlite;
let portal: FakePortal;
let handle: string;
let manager: string;
let outsider: string;
let files: ResignationFiles & { requestUpload: ReturnType<typeof vi.fn>; confirm: ReturnType<typeof vi.fn>; viewUrl: ReturnType<typeof vi.fn> };
let counter = 0;
let at = "2026-12-01T02:00:00Z"; // 1 Dec 2026, 10:00 in Manila
const clock = () => new Date(at);
const staff = { id: "u-ada", name: "Ada Okafor", username: "ada", email: "ada@example.test", role: "HR Officer" };
const boss = { id: "u-bea", name: "Bea Manager", username: "bea", email: "bea@example.test", role: "HRMS Manager" };
const resignations = (...session: [session?: string | undefined]) => employeeResignationFor(session.length ? session[0] : handle, db, files, clock);
const pdf = (over: Record<string, unknown> = {}) => ({ filename: "Resignation letter.pdf", contentType: "application/pdf", size: 1200, ...over });
const record = async (over: Record<string, unknown> = {}, ...session: [session?: string | undefined]) => {
  const letter = await resignations(...session).requestFile(1, "letter", pdf());
  return resignations(...session).record(1, { letterFileId: letter.fileId, receivedOn: "2026-12-01", lastWorkingDay: "2026-12-31", reason: "Better opportunity", rehireEligible: true,
    rehireRemark: "Good standing.", emailEmployee: true, ...over } as never);
};
const cancel = (over: Record<string, unknown> = {}, ...session: [session?: string | undefined]) =>
  resignations(...session).cancel(1, { remark: "Asked to stay after a salary adjustment.", ...over } as never);
const refused = async (run: Promise<unknown>) => run.then(() => "ok", (error) => (error instanceof ResignationError ? error.reason : error));
const employee = async () => (await db.query<{ status: string }>(`SELECT status FROM hrms_employees WHERE id = 1`)).rows[0].status;
const rows = async (table: string) => (await db.query<Record<string, any>>(`SELECT * FROM ${table} ORDER BY 1`)).rows; // eslint-disable-line @typescript-eslint/no-explicit-any
// The Portal sync's own events (requested, confirmed) are covered in access-cutoff.test.ts.
const events = async () => (await db.query<{ payload: Record<string, any> }>(`SELECT payload FROM hrms_audit_outbox WHERE payload->>'action' NOT IN ('access_cutoff.requested', 'access_cutoff.confirmed') ORDER BY payload->>'action'`)).rows.map((row) => row.payload); // eslint-disable-line @typescript-eslint/no-explicit-any
const trail = async () => (await db.query<{ kind: string; field: string; actor_name: string; new_value: any }>( // eslint-disable-line @typescript-eslint/no-explicit-any
  `SELECT kind, field, actor_name, new_value FROM hrms_employee_audit WHERE field IN ('resignation', 'status') ORDER BY id`)).rows;
const nightly = (when: string) => employeeActivationJob(db, () => new Date(when), async () => {})(new Request("http://hrms.test/api/cron/employee-activation", { headers: { authorization: "Bearer cron-secret" } }));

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
});
afterEach(async () => { await db.close(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("records a resignation: the letter is kept, the last day defaults 30 days on, the status stays, and the Activity, Audit event and email follow", async () => {
  await record();
  expect(await rows("hrms_resignations")).toMatchObject([{ employee_id: 1, status: "Active", received_on: expect.anything(), letter_file_name: "Resignation letter.pdf", reason: "Better opportunity", rehire_eligible: true, rehire_remark: "Good standing.", recorded_by_name: "Ada Okafor", access_cutoff: null }]);
  expect((await rows("hrms_resignation_files"))[0]).toMatchObject({ file_id: "file-1", purpose: "letter", status: "Active" });
  expect(await employee()).toBe("Regular");
  expect(await trail()).toEqual([{ kind: "edit", field: "resignation", actor_name: "Ada Okafor", new_value: { event: "recorded", lastWorkingDay: "2026-12-31" } }]);
  expect(await events()).toMatchObject([{ source: "HRMS", module: "Employee Information", action: "resignation.recorded", actor: { id: "u-ada" }, target: { type: "employee", id: "1" },
    metadata: { employee_id: 1, resignation_id: 1, notice_days: 30, employee_notified: true } }]);
});

it("defaults the last working day to received + 30 days and accepts a different one", async () => {
  const { defaultLastWorkingDay } = await import("@/lib/resignation-dates");
  expect(defaultLastWorkingDay("2026-12-01")).toBe("2026-12-31");
  expect(defaultLastWorkingDay("2026-01-15")).toBe("2026-02-14");
  await record({ lastWorkingDay: "2027-01-15" });
  expect((await resignations().list(1))[0]).toMatchObject({ lastWorkingDay: "2027-01-15", status: "Active" });
});

it("refuses a missing or foreign letter, a bad date or reason, and an Employee who cannot resign, changing nothing", async () => {
  const letter = await resignations().requestFile(1, "letter", pdf());
  const base = { letterFileId: letter.fileId, receivedOn: "2026-12-01", lastWorkingDay: "2026-12-31", reason: "Health", rehireEligible: false, rehireRemark: "", emailEmployee: false };
  const attempt = (over: Record<string, unknown>) => refused(resignations().record(1, { ...base, ...over } as never));
  expect(await attempt({ letterFileId: undefined })).toBe("validation");
  expect(await attempt({ letterFileId: "someone-elses" })).toBe("proof");
  expect(await attempt({ receivedOn: "2026-12-05" })).toBe("validation");
  expect(await attempt({ lastWorkingDay: "2026-11-20" })).toBe("validation");
  expect(await attempt({ lastWorkingDay: "2026-11-28", receivedOn: "2026-11-29" })).toBe("validation");
  expect(await attempt({ reason: "Bored" })).toBe("validation");
  expect(await attempt({ rehireEligible: "yes" })).toBe("validation");
  expect(await attempt({ rehireRemark: "x".repeat(301) })).toBe("validation");
  for (const status of ["Onboarding", "Resigned", "Terminated", "AWOL"]) {
    await db.exec(`UPDATE hrms_employees SET status = '${status}'`);
    expect(await attempt({}), status).toBe("locked");
  }
  for (const table of ["hrms_resignations", "hrms_audit_outbox", "hrms_offer_emails"]) expect(await rows(table)).toEqual([]);
});

it("allows one active resignation per Employee", async () => {
  await record();
  expect(await refused(record())).toBe("exists");
  expect(await rows("hrms_resignations")).toHaveLength(1);
});

it("returns the reason and the rehire answer only to a role with the HR-sensitive permission", async () => {
  await record();
  expect((await resignations(handle).list(1))[0]).not.toHaveProperty("reason");
  expect((await resignations(handle).list(1))[0]).not.toHaveProperty("rehireEligible");
  expect((await resignations(handle).list(1))[0]).not.toHaveProperty("rehireRemark");
  expect((await resignations(manager).list(1))[0]).toMatchObject({ reason: "Better opportunity", rehireEligible: true, rehireRemark: "Good standing." });
  expect(await refused(resignations(outsider).list(1))).toBe("denied");
  expect(await refused(resignations(undefined).list(1))).toBe("invalid");
});

it("opens the letter only for the HR-sensitive permission, and records the view in the audit trail", async () => {
  await record();
  expect(await refused(resignations(handle).viewFile(1, 1, "letter"))).toBe("denied");
  const response = await resignations(manager).viewFile(1, 1, "letter");
  expect(response.status).toBe(307);
  expect(response.headers.get("Location")).toBe("https://files.test/file-1");
  expect((await db.query(`SELECT 1 FROM hrms_employee_audit WHERE kind = 'reveal' AND field = 'resignationLetter' AND actor_name = 'Bea Manager'`)).rows).toHaveLength(1);
});

it("keeps the reason, remark, file name and dates out of every Audit event and Activity row", async () => {
  await record({ rehireRemark: "Secret remark" });
  await cancel({ remark: "Private cancel remark", proofFileId: (await resignations().requestFile(1, "proof", pdf({ filename: "Proof note.pdf" }))).fileId });
  const text = JSON.stringify([await events(), await trail()]);
  for (const secret of ["Better opportunity", "Secret remark", "Private cancel remark", "Resignation letter", "Proof note", "maria@example.test", "file-1", "file-2"]) expect(text).not.toContain(secret);
  // An Audit event holds ids, counts and flags only: not even a date.
  for (const date of ["2026-12-31", "2026-12-01", "Dec 2026"]) expect(JSON.stringify(await events())).not.toContain(date);
});

it("queues the confirmation email with the last working day only, and none when the toggle is off", async () => {
  await record();
  const email = (await rows("hrms_offer_emails"))[0];
  expect(email.id).toBe("resignation:1");
  expect(email.payload).toMatchObject({ to: "maria@example.test", app: "careers", title: "Your resignation is recorded" });
  expect(email.payload.body).toContain("31 Dec 2026");
  for (const secret of ["Better opportunity", "Good standing", "rehire"]) expect(JSON.stringify(email.payload)).not.toContain(secret);
  await cancel();
  await db.exec(`DELETE FROM hrms_offer_emails`);
  await record({ emailEmployee: false });
  expect((await rows("hrms_offer_emails")).filter((row) => row.id.startsWith("resignation:"))).toEqual([]);
});

it("sends the queued email through the gateway", async () => {
  vi.stubEnv("API_GATEWAY_URL", "https://gateway.test");
  vi.stubEnv("API_GATEWAY_KEY", "hrms-key");
  const sent: unknown[] = [];
  await record();
  vi.stubGlobal("fetch", async (_input: unknown, init?: RequestInit) => { sent.push(JSON.parse(String(init?.body))); return Response.json({}, { status: 201 }); });
  await deliverOfferEmails(db);
  expect(JSON.stringify(sent)).toContain("Your resignation is recorded");
  expect((await rows("hrms_offer_emails"))[0].delivered_at).not.toBeNull();
});

it("edits the last working day until it arrives, then refuses; the edit is in Activity and the Audit log", async () => {
  await record();
  await resignations().changeLastDay(1, { lastWorkingDay: "2026-12-20" });
  expect((await resignations().list(1))[0]).toMatchObject({ lastWorkingDay: "2026-12-20", lastDayChanges: 1 });
  expect((await trail()).at(-1)).toMatchObject({ field: "resignation", new_value: { event: "lastDayChanged", lastWorkingDay: "2026-12-20" } });
  expect((await events()).find((e) => e.action === "resignation.edited")).toMatchObject({ metadata: { employee_id: 1, resignation_id: 1, days_moved: -11 } });
  expect(await refused(resignations().changeLastDay(1, { lastWorkingDay: "2026-12-20" }))).toBe("validation");
  expect(await refused(resignations().changeLastDay(1, { lastWorkingDay: "2026-11-25" }))).toBe("validation");
  at = "2026-12-20T02:00:00Z"; // the last working day has arrived
  expect(await refused(resignations().changeLastDay(1, { lastWorkingDay: "2026-12-28" }))).toBe("validation");
  expect((await resignations().list(1))[0].lastWorkingDay).toBe("2026-12-20");
});

it("switches to Resigned after midnight following the last working day, idempotently, and records it as System", async () => {
  vi.stubEnv("CRON_SECRET", "cron-secret");
  await record();
  expect(await (await nightly("2026-12-31T05:00:00Z")).json()).toMatchObject({ ok: true, resigned: 0 }); // 31 Dec 13:00 Manila: the last working day itself
  expect(await employee()).toBe("Regular");
  expect(await (await nightly("2026-12-31T15:59:00Z")).json()).toMatchObject({ resigned: 0 }); // 31 Dec 23:59 Manila
  expect(await (await nightly("2026-12-31T16:05:00Z")).json()).toMatchObject({ resigned: 1 }); // 1 Jan 00:05 Manila
  expect(await employee()).toBe("Resigned");
  expect((await resignations().list(1))[0].status).toBe("Completed");
  expect(await (await nightly("2027-01-02T01:00:00Z")).json()).toMatchObject({ resigned: 0 });
  expect((await trail()).filter((row) => row.kind === "status")).toEqual([{ kind: "status", field: "status", actor_name: "System", new_value: "Resigned" }]);
  expect((await trail()).find((row) => row.field === "resignation" && row.new_value.event === "completed")).toMatchObject({ actor_name: "System" });
});

it("does not switch an Employee whose resignation was cancelled", async () => {
  vi.stubEnv("CRON_SECRET", "cron-secret");
  await record();
  await cancel();
  await nightly("2027-01-05T01:00:00Z");
  expect(await employee()).toBe("Regular");
});

it("accepts the cancellation up to 10 days before the last working day (the boundary day) and keeps the status", async () => {
  await record();
  at = "2026-12-21T15:00:00Z"; // 21 Dec 23:00 Manila: the last day to cancel (10 days before 31 Dec)
  await cancel();
  expect(await employee()).toBe("Regular");
  expect(await rows("hrms_resignations")).toMatchObject([{ status: "Cancelled", cancel_remark: "Asked to stay after a salary adjustment.", cancelled_by_name: "Ada Okafor", completed_at: null }]);
  expect((await trail()).at(-1)).toMatchObject({ field: "resignation", new_value: { event: "cancelled" } });
  expect((await events()).find((e) => e.action === "resignation.cancelled")).toMatchObject({ metadata: { employee_id: 1, resignation_id: 1, days_before_last_day: 10, proof_attached: false, employee_notified: true } });
});

it("refuses the cancellation the day after, with a clear message, and changes nothing", async () => {
  await record();
  at = "2026-12-21T16:30:00Z"; // 22 Dec 00:30 Manila
  const error = await cancel().catch((cause) => cause);
  expect(error).toBeInstanceOf(ResignationError);
  expect(error).toMatchObject({ reason: "validation", problem: "This resignation can no longer be cancelled. Cancelling closed on 21 Dec 2026, 10 days before the last working day." });
  expect((await rows("hrms_resignations"))[0].status).toBe("Active");
  expect(await events()).toHaveLength(1);
});

it("requires a remark and takes an optional proof", async () => {
  await record();
  expect(await refused(cancel({ remark: "   " }))).toBe("validation");
  expect(await refused(cancel({ remark: "x".repeat(301) }))).toBe("validation");
  expect(await refused(cancel({ proofFileId: "not-mine" }))).toBe("proof");
  const proof = await resignations().requestFile(1, "proof", pdf({ filename: "Signed note.pdf" }));
  await cancel({ proofFileId: proof.fileId });
  expect((await resignations().list(1))[0]).toMatchObject({ status: "Cancelled", cancelProofFileName: "Signed note.pdf", cancelProofUrl: "/api/employees/1/resignation/1/proof" });
  expect((await resignations(handle).viewFile(1, 1, "proof")).headers.get("Location")).toBe("https://files.test/file-2");
});

it("withdraws a scheduled access cut-off when it cancels, and says so in its own Audit event", async () => {
  await record();
  await db.exec(`UPDATE hrms_resignations SET access_cutoff = 'Scheduled'`);
  await cancel();
  expect((await resignations().list(1))[0]).toMatchObject({ status: "Cancelled", accessCutoff: "Withdrawn" });
  expect((await events()).map((e) => e.action)).toEqual(["access_cutoff.withdrawn", "resignation.cancelled", "resignation.recorded"]);
});

it("emails a cancellation confirmation, keeps the cancelled resignation in the history, and lets a new one be recorded later", async () => {
  await record();
  await cancel();
  expect((await rows("hrms_offer_emails")).map((row) => row.id)).toEqual(["resignation.cancel:1", "resignation:1"]);
  expect(JSON.stringify((await rows("hrms_offer_emails"))[0].payload)).not.toContain("salary adjustment");
  await record({ receivedOn: "2026-12-01", lastWorkingDay: "2027-01-01" });
  const list = await resignations().list(1);
  expect(list.map((item) => [item.id, item.status])).toEqual([["2", "Active"], ["1", "Cancelled"]]);
  expect(list[1]).toMatchObject({ cancelRemark: "Asked to stay after a salary adjustment.", lastWorkingDay: "2026-12-31" });
});

it("refuses to cancel or edit when there is no active resignation", async () => {
  expect(await refused(cancel())).toBe("none");
  expect(await refused(resignations().changeLastDay(1, { lastWorkingDay: "2026-12-20" }))).toBe("none");
  expect(await refused(resignations().requestFile(1, "proof", pdf()))).toBe("none");
});

it("changes everything or nothing: a failure while queuing the email leaves no resignation, trail row or event", async () => {
  await db.exec(`CREATE FUNCTION refuse_email() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'email outbox down'; END $$;
    CREATE TRIGGER refuse_email BEFORE INSERT ON hrms_offer_emails FOR EACH ROW EXECUTE FUNCTION refuse_email()`);
  await expect(record()).rejects.toThrow(/email outbox down/);
  for (const table of ["hrms_resignations", "hrms_audit_outbox"]) expect(await rows(table)).toEqual([]);
  expect(await trail()).toEqual([]);
  expect((await rows("hrms_resignation_files"))[0].status).toBe("Pending");
});

it("refuses without Employee Information", async () => {
  expect(await refused(record({}, outsider))).toBe("denied");
  expect(await refused(resignations(outsider).requestFile(1, "letter", pdf()))).toBe("denied");
  expect(await refused(resignations(undefined).cancel(1, { remark: "x" }))).toBe("invalid");
});

it("shows the plain message when file-storage refuses the letter, records nothing, and finishes on a retry of the same letter", async () => {
  const letter = await resignations().requestFile(1, "letter", pdf());
  const input = { letterFileId: letter.fileId, receivedOn: "2026-12-01", lastWorkingDay: "2026-12-31", reason: "Health", rehireEligible: false, rehireRemark: "", emailEmployee: false };
  files.confirm.mockRejectedValueOnce(refusalFor(422, "malware"));
  const refusal = await resignations().record(1, input as never).catch((e) => e);
  expect(refusal).toMatchObject({ reason: "unavailable", problem: refusalFor(422, "malware")!.message });
  expect((await db.query(`SELECT 1 FROM hrms_resignations`)).rows).toHaveLength(0);
  files.confirm.mockRejectedValueOnce(new UploadRefused(scannerBusyMessage, true));
  expect(await resignations().record(1, input as never).catch((e) => e)).toMatchObject({ reason: "unavailable", problem: scannerBusyMessage });
  await resignations().record(1, input as never);
  expect((await db.query(`SELECT 1 FROM hrms_resignations`)).rows).toHaveLength(1);
});
