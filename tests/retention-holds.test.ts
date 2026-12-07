import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { HoldError, holdLookup, retentionHoldsFor } from "@/lib/retention/holds";
import { hasLongDigitRun, holdProblem } from "@/lib/retention/holds-terms";
import { retentionJob } from "@/lib/retention-job";
import { countHoldsEnding } from "@/lib/retention/holds-read";
import { needsAttentionRows } from "@/lib/dashboard";
import { needsAttentionSummary } from "@/lib/dashboard-data";
import { FAKE_PORTAL_URL, FAKE_SECRET, FAKE_SYSTEM, FakePortal, portalFetch } from "./fake-portal";

let db: PGlite;
let portal: FakePortal;
let both: string;
let hrOnly: string;
let appsOnly: string;
let outsider: string;
let at = "2026-12-07T02:00:00Z"; // 7 Dec 2026, 10:00 in Manila
const clock = () => new Date(at);
const hr = { id: "u-ada", name: "Ada Okafor", username: "ada", email: "ada@example.test", role: "HR Officer" };
const holds = (handle: string | undefined = both) => retentionHoldsFor(handle, db, clock);
const refused = async (run: Promise<unknown>) => run.then(() => "ok", (error) => (error instanceof HoldError ? error.reason : error));
const rows = async () => (await db.query<Record<string, any>>(`SELECT * FROM hrms_retention_holds ORDER BY id`)).rows; // eslint-disable-line @typescript-eslint/no-explicit-any
const events = async () => (await db.query<{ payload: Record<string, any> }>(`SELECT payload FROM hrms_audit_outbox WHERE payload->>'action' LIKE 'retention%' ORDER BY payload->>'occurred_at', id`)).rows.map((row) => row.payload); // eslint-disable-line @typescript-eslint/no-explicit-any

beforeEach(async () => {
  at = "2026-12-07T02:00:00Z";
  db = new PGlite();
  for (const fixture of ["careers-job-postings.sql", "careers-applications.sql"]) await db.exec(await readFile(new URL(`./fixtures/${fixture}`, import.meta.url), "utf8"));
  await db.exec(`CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text NOT NULL, email text NOT NULL UNIQUE)`);
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter((n) => n.endsWith(".sql")).sort()) await db.exec(await readFile(new URL(name, directory), "utf8"));
  await db.exec(`CREATE SCHEMA neon_auth; CREATE TABLE neon_auth."user" (id text PRIMARY KEY);`);
  portal = new FakePortal();
  both = portal.signIn(hr, ["Employee Information", "Applications"]);
  hrOnly = portal.signIn({ ...hr, id: "u-bea", username: "bea", name: "Bea Manager" }, ["Employee Information"]);
  appsOnly = portal.signIn({ ...hr, id: "u-cy", username: "cy", name: "Cy Reyes" }, ["Applications"]);
  outsider = portal.signIn({ ...hr, id: "u-bo", username: "bo", name: "Bo Dela Cruz" }, ["Performance"]);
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
});
afterEach(async () => { await db.close(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("places a hold on an Employee with a reason and no end date, and reads it back for HR", async () => {
  await holds().place("employee", "1", { reason: "  Labour case   pending ", remark: "Ask legal first.", endsOn: "" });
  expect(await holds().read("employee", "1")).toEqual({ id: 1, placedByName: "Ada Okafor", placedOn: "2026-12-07", endsOn: null, reason: "Labour case pending", remark: "Ask legal first." });
  expect(await holds().read("employee", "2")).toBeNull();
});

it("records every placement and lift as an Audit Event with the Staff member and no personal data", async () => {
  await holds().place("employee", "1", { reason: "Labour case pending", remark: "Ask legal first.", endsOn: "2026-12-20" });
  await holds().lift("employee", "1");
  const sent = await events();
  expect(sent.map((event) => event.action)).toEqual(["retention_hold.placed", "retention_hold.lifted"]);
  expect(sent[0]).toMatchObject({ source: "HRMS", module: "Employee Information", actor: { id: "u-ada", display_name: "Ada Okafor" }, target: { type: "employee", id: "1" }, metadata: { subject_kind: "employee", subject_id: "1", has_end_date: true } });
  const text = JSON.stringify(sent);
  for (const secret of ["Labour", "legal", "Maria", "maria@example.test", "Santos"]) expect(text).not.toContain(secret);
});

it("lets a Staff member holding Applications hold an Applicant, and Employee Information an Employee, and refuses everyone else", async () => {
  expect(await refused(holds(appsOnly).place("applicant", "1", { reason: "Dispute" }))).toBe("ok");
  expect(await refused(holds(appsOnly).place("employee", "1", { reason: "Dispute" }))).toBe("denied");
  expect(await refused(holds(hrOnly).place("applicant", "1", { reason: "Dispute" }))).toBe("denied");
  expect(await refused(holds(hrOnly).place("employee", "1", { reason: "Dispute" }))).toBe("ok");
  expect(await refused(holds(outsider).place("employee", "1", { reason: "Dispute" }))).toBe("denied");
  expect(await refused(retentionHoldsFor(undefined, db, clock).place("employee", "1", { reason: "Dispute" }))).toBe("invalid");
  expect(await refused(holds(outsider).lift("employee", "1"))).toBe("denied");
  expect(await refused(holds(appsOnly).lift("employee", "1"))).toBe("denied");
  expect(await refused(holds(hrOnly).read("applicant", "1"))).toBe("denied");
  expect(await rows()).toHaveLength(2);
});

it("refuses a missing reason, a reason with a long digit run, a past end date and an unknown record, saving nothing", async () => {
  const attempt = (input: Record<string, unknown>, id = "1") => refused(holds().place("employee", id, input as never));
  expect(await attempt({ reason: "" })).toBe("validation");
  expect(await attempt({ reason: "   " })).toBe("validation");
  expect(await attempt({ reason: "ID 09171234567" })).toBe("validation");
  expect(await attempt({ reason: "Dispute", remark: "Call 0917 123 4567" })).toBe("validation");
  expect(await attempt({ reason: "Dispute", endsOn: "2026-12-06" })).toBe("validation");
  expect(await attempt({ reason: "Dispute", endsOn: "2026-02-30" })).toBe("validation");
  expect(await attempt({ reason: "Dispute" }, "999")).toBe("not-found");
  expect(await attempt({ reason: "Dispute" }, "abc")).toBe("validation");
  expect(await rows()).toEqual([]);
  expect(await events()).toEqual([]);
});

it("allows only one active hold per record, and a hold can be placed again after it is lifted", async () => {
  await holds().place("employee", "1", { reason: "First" });
  expect(await refused(holds().place("employee", "1", { reason: "Second" }))).toBe("exists");
  await holds().lift("employee", "1");
  expect(await refused(holds().lift("employee", "1"))).toBe("none");
  await holds().place("employee", "1", { reason: "Second" });
  expect((await rows()).map((row) => [row.reason, row.end_kind])).toEqual([["First", "lifted"], ["Second", null]]);
});

it("lifts itself on the end date: still held on the day, ended the day after, with an Audit Event", async () => {
  await holds().place("employee", "1", { reason: "Until the hearing", endsOn: "2026-12-10" });
  at = "2026-12-10T10:00:00Z"; // 10 Dec 18:00 in Manila
  expect(await holds().read("employee", "1")).not.toBeNull();
  at = "2026-12-10T17:00:00Z"; // 11 Dec 01:00 in Manila
  expect(await holds().read("employee", "1")).toBeNull();
  expect(await holds().expireDue()).toBe(1);
  expect(await holds().expireDue()).toBe(0);
  expect((await rows())[0]).toMatchObject({ end_kind: "expired" });
  expect((await events()).map((event) => event.action)).toEqual(["retention_hold.placed", "retention_hold.expired"]);
  await holds().place("employee", "1", { reason: "A new one" });
});

it("tells the retention routine whether a record is held today", async () => {
  await holds().place("applicant", "1", { reason: "Dispute", endsOn: "2026-12-08" });
  expect(await holdLookup(db, "2026-12-08")("applicant", "1")).toBe(true);
  expect(await holdLookup(db, "2026-12-09")("applicant", "1")).toBe(false);
  expect(await holdLookup(db, "2026-12-07")("employee", "1")).toBe(false);
});

it("counts holds ending within 14 days by kind, and shows them on Needs attention only to the Module that owns the record", async () => {
  await holds().place("employee", "1", { reason: "A", endsOn: "2026-12-21" });
  await holds().place("applicant", "1", { reason: "B", endsOn: "2026-12-09" });
  expect(await countHoldsEnding(db, "2026-12-07")).toEqual({ employee: 1, applicant: 1 });
  const summary = await needsAttentionSummary(clock(), db);
  expect(summary.holdsEnding).toEqual({ employee: 1, applicant: 1 });
  const rows = (pages: string[]) => needsAttentionRows({ needsAttention: summary } as never, clock(), pages)!.rows.filter((row) => row.id.startsWith("holds")).map((row) => [row.id, row.count, row.href]);
  expect(rows(["/employee-information", "/applicants"])).toEqual([["holds-employee", 1, "/employee-information"], ["holds-applicant", 1, "/applicants"]]);
  expect(rows(["/employee-information"])).toEqual([["holds-employee", 1, "/employee-information"]]);
  expect(rows(["/offers"])).toEqual([]);
});

it("adds no Needs attention line when no hold ends within 14 days", async () => {
  await holds().place("employee", "1", { reason: "A", endsOn: "2026-12-22" });
  await holds().place("applicant", "1", { reason: "B" });
  expect(await countHoldsEnding(db, "2026-12-07")).toEqual({ employee: 0, applicant: 0 });
  expect((await needsAttentionSummary(clock(), db)).holdsEnding).toBeUndefined();
});

it("validates text and dates without a database", () => {
  expect(hasLongDigitRun("case 2026-12-01")).toBe(false);
  expect(hasLongDigitRun("1234567")).toBe(true);
  expect(hasLongDigitRun("12-34-56-78-90")).toBe(true);
  expect(holdProblem({ reason: "Dispute", remark: "", endsOn: "2026-12-07" }, "2026-12-07")).toEqual({ hold: { reason: "Dispute", remark: null, endsOn: "2026-12-07" } });
  expect(holdProblem({ reason: "x".repeat(201) }, "2026-12-07")).toMatchObject({ problem: expect.stringContaining("200") });
  expect(holdProblem({ reason: 5 }, "2026-12-07")).toMatchObject({ problem: expect.any(String) });
});

it("the nightly job ends expired holds, needs the cron secret and reports counts only", async () => {
  vi.stubEnv("CRON_SECRET", "cron-secret");
  await holds().place("employee", "1", { reason: "Until the hearing", endsOn: "2026-12-08" });
  at = "2026-12-20T02:00:00Z";
  const run = (headers: Record<string, string> = {}) => retentionJob(db, clock, async () => true, [])(new Request("http://hrms.test/api/cron/retention", { headers }));
  expect((await run()).status).toBe(401);
  const response = await run({ authorization: "Bearer cron-secret" });
  expect(await response.json()).toEqual({ ok: true, expiredHolds: 1, careersAccountsRemoved: 0, reportOnly: false, runs: {} });
  expect((await rows())[0]).toMatchObject({ end_kind: "expired" });
});

it("holds an HR-added Applicant, whose id is negative", async () => {
  await db.exec(`INSERT INTO hrms_manual_applications (full_name,email,mobile,address,job_posting_id,expected_salary,available_from,added_by_name)
    VALUES ('Ana Cruz','ana@x.test','09170000001','Pasig','posting-1',1,'2025-01-01','Ada')`);
  await holds().place("applicant", "-1", { reason: "Dispute" });
  expect(await holds().read("applicant", "-1")).toMatchObject({ reason: "Dispute" });
  expect(await holdLookup(db, "2026-12-07")("applicant", "-1")).toBe(true);
});
