import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PortalNoticeError, countActiveNotices, employeePortalNoticeFor, parseNotice, portalNoticeReceiver, readActiveNotice } from "@/lib/portal-access-notice";
import { noticeBody, noticeChip, noticeTitle } from "@/lib/portal-access-notice-view";
import { needsAttentionRows } from "@/lib/dashboard";
import { needsAttentionSummary } from "@/lib/dashboard-data";
import { FAKE_PORTAL_URL, FAKE_SECRET, FAKE_SYSTEM, FakePortal, portalFetch } from "./fake-portal";

let db: PGlite;
let portal: FakePortal;
let handle: string;
let outsider: string;
const staff = { id: "u-ada", name: "Ada Okafor", username: "ada", email: "ada@example.test", role: "HR Officer" };
const notice = (over: Record<string, unknown> = {}) => ({ id: "n-1", reference: "RQ-0001", workEmail: "maria@example.test", state: "deactivated", cutOffAt: "2026-12-05T02:00:00.000Z",
  reason: "Suspended", actor: "Jude Nitram", occurredAt: "2026-12-05T02:00:00.000Z", ...over });
const receiver = () => portalNoticeReceiver(db as never);
const rows = async () => (await db.query<Record<string, any>>(`SELECT * FROM hrms_portal_access_notices ORDER BY employee_id`)).rows; // eslint-disable-line @typescript-eslint/no-explicit-any
const active = () => readActiveNotice(db as never, 1);
const mine = (session = handle) => employeePortalNoticeFor(session, db as never);

beforeEach(async () => {
  db = new PGlite();
  for (const fixture of ["careers-job-postings.sql", "careers-applications.sql"]) await db.exec(await readFile(new URL(`./fixtures/${fixture}`, import.meta.url), "utf8"));
  await db.exec(`CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text NOT NULL, email text NOT NULL UNIQUE)`);
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter((n) => n.endsWith(".sql")).sort()) await db.exec(await readFile(new URL(name, directory), "utf8"));
  await db.exec(`CREATE SCHEMA neon_auth; CREATE TABLE neon_auth."user" (id text PRIMARY KEY);`);
  portal = new FakePortal();
  handle = portal.signIn(staff, ["Employee Information"]);
  outsider = portal.signIn({ ...staff, id: "u-bo", username: "bo", name: "Bo Dela Cruz" }, ["Performance"]);
  vi.stubGlobal("fetch", portalFetch(portal));
  vi.stubEnv("PORTAL_URL", FAKE_PORTAL_URL);
  vi.stubEnv("PORTAL_SYSTEM_NAME", FAKE_SYSTEM);
  vi.stubEnv("PORTAL_SYSTEM_SECRET", FAKE_SECRET);
  vi.stubEnv("HRMS_DEV_BYPASS", "");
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
  await db.exec(`UPDATE hrms_employees SET status = 'Regular'`);
  await db.exec(`INSERT INTO hrms_account_requests (employee_id,status,work_email,portal_role,access_needed_from,personal_email,requester_id,requester_name)
    VALUES (1,'login_sent','Maria.Work@Example.test','Staff','2026-11-20','maria@example.test','u-ada','Ada Okafor')`);
});
afterEach(async () => { await db.close(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("stores the notice for the Employee found by Account request reference, and shows the banner without changing status", async () => {
  expect(await receiver().receive(notice())).toEqual({ matched: true });
  expect(await active()).toEqual({ state: "deactivated", cutOffAt: expect.any(String), reason: "Suspended", actor: "Jude Nitram", occurredAt: expect.any(String) });
  expect((await db.query(`SELECT status FROM hrms_employees`)).rows).toEqual([{ status: "Regular" }]);
  expect(await countActiveNotices(db as never)).toBe(1);
});

it("finds the Employee by work email, ignoring case, when there is no reference or it is unknown", async () => {
  await receiver().receive(notice({ reference: null, workEmail: "MARIA.work@example.TEST" }));
  expect(await active()).not.toBeNull();
  await db.exec(`DELETE FROM hrms_portal_access_notices`);
  await receiver().receive(notice({ id: "n-2", reference: "RQ-9999", workEmail: "maria.work@example.test" }));
  expect(await active()).not.toBeNull();
});

it("ignores a notice that matches no Employee, and answers as a success", async () => {
  expect(await receiver().receive(notice({ reference: "RQ-9999", workEmail: "nobody@example.test" }))).toEqual({ matched: false });
  expect(await rows()).toEqual([]);
});

it("clears the banner on a reactivated notice, and an older suspension arriving late does not bring it back", async () => {
  await receiver().receive(notice());
  await receiver().receive(notice({ id: "n-2", state: "reactivated", cutOffAt: null, reason: null, occurredAt: "2026-12-06T02:00:00.000Z" }));
  expect(await active()).toBeNull();
  expect(await countActiveNotices(db as never)).toBe(0);
  await receiver().receive(notice({ id: "n-0", occurredAt: "2026-12-04T02:00:00.000Z" }));
  expect(await active()).toBeNull();
  expect((await rows())[0]).toMatchObject({ state: "reactivated", notice_id: "n-2" });
});

it("treats a repeat delivery as already applied", async () => {
  await receiver().receive(notice());
  await receiver().receive(notice());
  expect(await rows()).toHaveLength(1);
  await mine().dismiss(1);
  await receiver().receive(notice());
  expect(await active()).toBeNull();
});

it("lets HR dismiss the banner until a newer notice arrives", async () => {
  await receiver().receive(notice());
  await mine().dismiss(1);
  expect(await active()).toBeNull();
  expect(await countActiveNotices(db as never)).toBe(0);
  await receiver().receive(notice({ id: "n-3", state: "scheduled", occurredAt: "2026-12-07T02:00:00.000Z", cutOffAt: "2026-12-20T16:00:00.000Z" }));
  expect(await active()).toMatchObject({ state: "scheduled" });
  expect((await db.query(`SELECT status FROM hrms_employees`)).rows).toEqual([{ status: "Regular" }]);
});

it("reads and dismisses only for Staff who hold Employee Information", async () => {
  await receiver().receive(notice());
  await expect(mine(outsider).active(1)).rejects.toMatchObject({ reason: "denied" });
  await expect(mine(outsider).dismiss(1)).rejects.toBeInstanceOf(PortalNoticeError);
  await expect(mine(handle).active(0)).rejects.toMatchObject({ reason: "validation" });
  expect(await mine().active(1)).not.toBeNull();
});

it("rejects a malformed delivery and never keeps the remark or any other extra field", async () => {
  for (const bad of [{}, notice({ id: "" }), notice({ state: "paused" }), notice({ workEmail: "nope" }), notice({ occurredAt: "yesterday" }), notice({ reference: "R-1" }), notice({ cutOffAt: "soon" })]) {
    await expect(receiver().receive(bad)).rejects.toMatchObject({ reason: "validation" });
  }
  await receiver().receive({ ...notice(), remark: "Private reason text", note: "x" });
  expect(JSON.stringify(await rows())).not.toMatch(/Private reason text/);
  expect(parseNotice({ ...notice(), remark: "x" })).not.toHaveProperty("remark");
});

it("words the banner for a suspension and for a scheduled one", () => {
  const base = { state: "deactivated" as const, cutOffAt: "2026-12-05T02:00:00.000Z", reason: "Suspended", actor: "Jude Nitram", occurredAt: "2026-12-05T02:00:00.000Z" };
  expect(noticeTitle(base)).toBe("Portal access suspended by Jude Nitram on 5 Dec 2026 · Reason: Suspended");
  expect(noticeChip(base)).toBe("Portal access suspended");
  expect(noticeBody(base)).toContain("Employee status is unchanged");
  expect(noticeTitle({ ...base, state: "scheduled", reason: null })).toBe("Portal access set to end by Jude Nitram on 5 Dec 2026");
  expect(noticeChip({ state: "scheduled" })).toBe("Portal access ending");
});

it("adds a Needs attention line for Employee Information only while a notice is waiting", async () => {
  const now = new Date("2026-12-07T02:00:00Z");
  const lines = async (pages: string[]) => needsAttentionRows({ needsAttention: await needsAttentionSummary(now, db as never) } as never, now, pages)!.rows.filter((row) => row.id === "portal-suspended").map((row) => [row.count, row.href]);
  expect(await lines(["/employee-information"])).toEqual([]);
  await receiver().receive(notice());
  expect(await lines(["/employee-information"])).toEqual([[1, "/employee-information"]]);
  expect(await lines(["/offers"])).toEqual([]);
  await mine().dismiss(1);
  expect(await lines(["/employee-information"])).toEqual([]);
});
