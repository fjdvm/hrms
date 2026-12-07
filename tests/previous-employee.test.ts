import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PreviousEmployeeError, previousEmployeeFor } from "@/lib/previous-employee";
import { notEligible } from "@/lib/previous-employee-terms";
import { FORBIDDEN_LEAVING_METADATA } from "@/lib/audit-catalog";
import { FAKE_PORTAL_URL, FAKE_SECRET, FAKE_SYSTEM, FakePortal, portalFetch } from "./fake-portal";

let db: PGlite;
let portal: FakePortal;
let both: string;
let appsOnly: string;
const staff = { id: "u-ada", name: "Ada Okafor", username: "ada", email: "ada@example.test", role: "HR Officer" };
const boss = { id: "u-bea", name: "Bea Manager", username: "bea", email: "bea@example.test", role: "HRMS Manager" };
beforeEach(async () => {
  db = new PGlite();
  for (const fixture of ["careers-job-postings.sql", "careers-applications.sql"]) await db.exec(await readFile(new URL(`./fixtures/${fixture}`, import.meta.url), "utf8"));
  await db.exec(`CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text NOT NULL, email text NOT NULL UNIQUE)`);
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter((n) => n.endsWith(".sql")).sort()) await db.exec(await readFile(new URL(name, directory), "utf8"));
  await db.exec(`CREATE SCHEMA neon_auth; CREATE TABLE neon_auth."user" (id text PRIMARY KEY);`);
  portal = new FakePortal();
  both = portal.signIn(boss, ["Applications", "Employee Information"]);
  appsOnly = portal.signIn({ ...staff, id: "u-cy", username: "cy", name: "Cy Reyes" }, ["Applications"]);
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
  await db.exec(`UPDATE hrms_employees SET mobile = '0917 220 6612', email = 'maria.work@brenraphaels.test'`);
});
afterEach(async () => { await db.close(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const people = (...session: [session?: string | undefined]) => previousEmployeeFor(session.length ? session[0] : both, db);
const refused = async (run: Promise<unknown>) => run.then(() => "ok", (error) => (error instanceof PreviousEmployeeError ? error.reason : error));
const rows = async (table: string) => (await db.query<Record<string, any>>(`SELECT * FROM ${table} ORDER BY 1`)).rows; // eslint-disable-line @typescript-eslint/no-explicit-any
const events = async () => (await db.query<{ payload: Record<string, any> }>(`SELECT payload FROM hrms_audit_outbox WHERE payload->>'action' LIKE 'previous_employee_flag.%' ORDER BY payload->>'action', id`)).rows.map((r) => r.payload); // eslint-disable-line @typescript-eslint/no-explicit-any
let applicants = 1;
/** Receives a Careers Application the way Careers does: a plain insert. The trigger runs the check. */
const apply = async (fullName: string, phone = "0999 000 1111") => {
  const n = ++applicants;
  await db.exec(`INSERT INTO applicant_profiles VALUES ('person-${n}','${fullName.replace(/'/g, "''")}','p${n}@example.test');
    INSERT INTO applications (applicant_id,job_posting_id,reference_number,status,profile_snapshot,documents_snapshot,consented_at)
    VALUES ('person-${n}','posting-1','REF-${n}','Screening','{"fullName":"${fullName}","phone":"${phone}"}'::jsonb,'[]'::jsonb,now())`);
  return (await db.query<{ id: number }>(`SELECT max(id) AS id FROM applications`)).rows[0].id;
};
const leave = (status = "Resigned") => db.exec(`UPDATE hrms_employees SET status = '${status}'`);
const resign = (eligible: boolean, remark: string | null) => db.query(`INSERT INTO hrms_resignations (employee_id, received_on, last_working_day, letter_file_id, letter_file_name, reason, rehire_eligible, rehire_remark, email_employee, recorded_by_id, recorded_by_name, status)
  VALUES (1, '2026-11-30', '2026-12-31', 'letter-1', 'Letter.pdf', 'Better opportunity', $1, $2, false, 'u-ada', 'Ada Okafor', 'Completed')`, [eligible, remark]);

beforeEach(() => { applicants = 1; });

it("flags names that differ only by case, accents or spacing, ignoring a middle name, and not different names", async () => {
  await leave();
  const same = await apply("  MARÍA   santos ");
  const middle = await apply("Maria Luisa Santos");
  const other = await apply("Maria Santiago");
  const first = await apply("Mario Santos");
  expect((await rows("hrms_previous_employee_flags")).map((f) => f.application_id)).toEqual([same, middle]);
  expect((await rows("hrms_previous_employee_flags"))[0]).toMatchObject({ employee_id: 1, source: "name", matched_on: ["first_name", "last_name"], state: "open" });
  expect([other, first]).not.toContain(undefined);
});

it("only past employees match: a Regular employee, and the Employee made from this very Application, never do", async () => {
  await apply("Maria Santos");
  expect(await rows("hrms_previous_employee_flags")).toEqual([]); // Regular
  await leave("AWOL");
  await apply("Maria Santos");
  expect(await rows("hrms_previous_employee_flags")).toHaveLength(1);
  await db.exec(`UPDATE hrms_employees SET status = 'Probationary'`);
  await resign(true, null);
  const completed = await apply("María Santos");
  expect((await rows("hrms_previous_employee_flags")).map((f) => f.application_id)).toContain(completed); // a completed resignation counts too
  expect((await rows("hrms_previous_employee_flags")).map((f) => f.application_id)).not.toContain(1); // application 1 made the Employee
});

it("runs one indexed lookup, so receiving an Application never scans the Employees", async () => {
  await db.exec(`SET enable_seqscan = off`);
  const plan = (await db.query<{ "QUERY PLAN": string }>(`EXPLAIN SELECT e.id FROM hrms_employees e WHERE hrms_name_key(e.full_name) = hrms_name_key('María Santos')`)).rows.map((r) => r["QUERY PLAN"]).join("\n");
  expect(plan).toContain("hrms_employees_name_key");
  expect(plan).not.toContain("Seq Scan");
  expect((await db.query<{ k: string }>(`SELECT hrms_name_key('  MARÍA   santos ') AS k`)).rows[0].k).toBe("maria santos");
  expect((await db.query<{ k: string | null }>(`SELECT hrms_name_key('   ') AS k`)).rows[0].k).toBeNull();
});

it("shows a same-mobile hint only when the last ten digits match, and the system raises an Audit event with ids and flags only", async () => {
  await leave();
  const same = await apply("Maria Santos", "+63 917-220-6612");
  const different = await apply("Maria Santos", "0918 000 0000");
  const flags = await rows("hrms_previous_employee_flags");
  expect(flags.map((f) => [f.application_id, f.same_mobile])).toEqual([[same, true], [different, false]]);
  const sent = await events();
  expect(sent).toMatchObject([{ source: "HRMS", module: "Employee Information", action: "previous_employee_flag.raised", actor: { type: "system", id: "hrms" }, target: { type: "application" }, metadata: { employee_id: 1, source: "name", same_mobile: true } }, { metadata: { same_mobile: false } }]);
  expect(JSON.stringify(sent)).not.toMatch(/Maria|Santos|0917|Cashier|Better opportunity/);
  for (const event of sent) expect(Object.keys(event.metadata).filter((key) => FORBIDDEN_LEAVING_METADATA.test(key))).toEqual([]);
});

it("still flags a former employee who has no mobile number on record, with no same-mobile hint", async () => {
  await leave();
  await db.exec(`UPDATE hrms_employees SET mobile = NULL`);
  const id = await apply("Maria Santos", "0917 220 6612");
  expect((await rows("hrms_previous_employee_flags")).map((f) => [f.application_id, f.same_mobile])).toEqual([[id, false]]);
});

it("also checks an Application HR adds by hand", async () => {
  await leave();
  await db.exec(`INSERT INTO hrms_manual_applications (full_name,email,mobile,address,job_posting_id,expected_salary,available_from,added_by_name) VALUES ('maria SANTOS','m@example.test','0917 220 6612','Cainta','posting-1',15000,'2026-12-20','Ada')`);
  expect(await rows("hrms_previous_employee_flags")).toMatchObject([{ application_id: -1, same_mobile: true }]);
});

it("the backfill flags existing Applications once, and running it again changes nothing, even after a dismissal", async () => {
  await leave();
  await db.exec(`ALTER TABLE applications DISABLE TRIGGER hrms_careers_application_flagged`);
  const id = await apply("Maria Santos");
  await db.exec(`ALTER TABLE applications ENABLE TRIGGER hrms_careers_application_flagged`);
  expect(await rows("hrms_previous_employee_flags")).toEqual([]);
  expect((await db.query<{ n: number }>(`SELECT hrms_backfill_previous_employee_flags() AS n`)).rows[0].n).toBe(1);
  expect((await db.query<{ n: number }>(`SELECT hrms_backfill_previous_employee_flags() AS n`)).rows[0].n).toBe(0);
  const flag = (await rows("hrms_previous_employee_flags"))[0];
  await people().dismiss(id, flag.id);
  expect((await db.query<{ n: number }>(`SELECT hrms_backfill_previous_employee_flags() AS n`)).rows[0].n).toBe(0);
  expect(await people().flag(id)).toBeNull();
});

it("the banner summary names the match and the dates, and never carries status, eligibility or reason", async () => {
  await leave();
  await resign(false, "Did not return equipment.");
  const id = await apply("Maria Santos", "0917 220 6612");
  const flag = await people().flag(id);
  expect(flag).toMatchObject({ state: "open", source: "name", sameMobile: true, employeeNumber: "BR-EMP-0001", name: "Maria Santos", position: "Cashier", branch: "Cainta", startDate: "2026-06-01", endDate: "2026-12-31", canSeeDetails: true });
  expect(JSON.stringify(flag)).not.toMatch(/status|eligib|rehire|reason|Better opportunity|equipment|Resigned/i);
  expect((await people(appsOnly).flag(id))?.canSeeDetails).toBe(false);
  expect(await people().flag(999)).toBeNull();
  expect((await people().states([id, 999])).get(id)).toBe("open");
});

it("confirming reveals status, rehire eligibility and remark, never the reason, and only to Employee Information", async () => {
  await leave();
  await resign(false, "Did not return equipment.");
  const id = await apply("Maria Santos");
  const flag = (await people().flag(id))!;
  expect(await refused(people().details(id))).toBe("not-found"); // not confirmed yet
  await people().confirm(id, flag.id);
  expect((await people().flag(id))?.state).toBe("confirmed");
  const details = await people().details(id);
  expect(details).toMatchObject({ employeeId: 1, status: "Resigned", rehireEligible: false, rehireRemark: "Did not return equipment.", endDate: "2026-12-31" });
  expect(notEligible(details)).toBe(true);
  expect(JSON.stringify(details)).not.toContain("Better opportunity");
  expect(await refused(people(appsOnly).details(id))).toBe("denied");
  expect(await refused(people().confirm(id, flag.id))).toBe("not-found"); // no longer open
});

it("shows no warning for an eligible person or one with no answer on record", async () => {
  await leave("Terminated");
  const none = await apply("Maria Santos");
  await people().confirm(none, (await people().flag(none))!.id);
  expect(notEligible(await people().details(none))).toBe(false);
  expect((await people().details(none)).rehireEligible).toBeNull();
  await resign(true, null);
  const eligible = await apply("Maria Santos");
  await people().confirm(eligible, (await people().flag(eligible))!.id);
  expect(notEligible(await people().details(eligible))).toBe(false);
});

it("dismissing is permanent for that Application and removes the badge and banner, and a new Application is still checked", async () => {
  await leave();
  const id = await apply("Maria Santos");
  await people().dismiss(id, (await people().flag(id))!.id);
  expect(await people().flag(id)).toBeNull();
  expect((await people().states([id])).size).toBe(0);
  expect((await rows("hrms_previous_employee_flags"))[0]).toMatchObject({ state: "dismissed", decided_by_name: "Bea Manager" });
  expect(await refused(people().dismiss(id, 1))).toBe("not-found");
  const next = await apply("Maria Santos");
  expect((await people().flag(next))?.state).toBe("open");
});

it("searches past employees by name or Employee ID only, and links one by hand as an open flag that can be confirmed or dismissed", async () => {
  const id = await apply("Someone Else");
  expect(await people().search("Maria")).toEqual([]); // a Regular employee is not a past one
  await leave();
  expect(await people().search("mari")).toMatchObject([{ id: 1, employeeNumber: "BR-EMP-0001", name: "Maria Santos", position: "Cashier" }]);
  expect(await people().search("br-emp-0001")).toHaveLength(1);
  expect(await people().search("%")).toEqual([]);
  expect(await people().search("m")).toEqual([]);
  await people().link(id, 1);
  const flag = (await people().flag(id))!;
  expect(flag).toMatchObject({ state: "open", source: "manual", sameMobile: false });
  expect((await rows("hrms_previous_employee_flags"))[0]).toMatchObject({ source: "manual", matched_on: ["manual"], raised_by_name: "Bea Manager" });
  expect(await refused(people().link(id, 1))).toBe("not-found"); // already flagged
  await people().dismiss(id, flag.id);
  await people().link(id, 1); // a deliberate link reopens a dismissed one
  expect((await people().flag(id))?.state).toBe("open");
  await people().confirm(id, (await people().flag(id))!.id);
  expect((await people().flag(id))?.state).toBe("confirmed");
  expect(await refused(people().link(id, 99))).toBe("not-found");
  expect(await refused(people().link(0, 1))).toBe("validation");
});

it("records confirm, dismiss and link as Audit events with ids only", async () => {
  await leave();
  const a = await apply("Maria Santos");
  const b = await apply("Maria Santos");
  const c = await apply("Other Person");
  await people().confirm(a, (await people().flag(a))!.id);
  await people().dismiss(b, (await people().flag(b))!.id);
  await people().link(c, 1);
  const sent = (await events()).filter((e) => e.actor.type === "user");
  expect(sent.map((e) => e.action)).toEqual(["previous_employee_flag.confirmed", "previous_employee_flag.dismissed", "previous_employee_flag.linked_manually"]);
  expect(sent[0]).toMatchObject({ actor: { id: "u-bea" }, target: { type: "application", id: String(a) }, metadata: { application_id: a, employee_id: 1 } });
  expect(JSON.stringify(sent)).not.toMatch(/Maria|Santos|Cashier|Better opportunity|equipment/);
  for (const event of sent) expect(Object.keys(event.metadata).filter((key) => FORBIDDEN_LEAVING_METADATA.test(key))).toEqual([]);
});

it("needs the Applications Module for the badge, banner, confirm, dismiss, search and link", async () => {
  await leave();
  const id = await apply("Maria Santos");
  const noApps = portal.signIn({ ...staff, id: "u-dd", username: "dd", name: "Dee" }, ["Employee Information"]);
  for (const run of [(p: ReturnType<typeof people>) => p.flag(id), (p: ReturnType<typeof people>) => p.states([id]), (p: ReturnType<typeof people>) => p.confirm(id, 1), (p: ReturnType<typeof people>) => p.dismiss(id, 1), (p: ReturnType<typeof people>) => p.search("Maria"), (p: ReturnType<typeof people>) => p.link(id, 1), (p: ReturnType<typeof people>) => p.details(id)])
    expect(await refused(run(people(noApps)))).toBe("denied");
  expect(await refused(people(undefined).flag(id))).toBe("invalid");
  expect((await rows("hrms_previous_employee_flags"))[0].state).toBe("open");
});
