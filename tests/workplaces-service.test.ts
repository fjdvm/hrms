import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { workplacesFor, WorkplaceError } from "@/lib/workplaces/service";
import { PosReadError } from "@/lib/pos-api-client";
import { FakePortal, portalFetch, FAKE_PORTAL_URL, FAKE_SECRET, FAKE_SYSTEM } from "./fake-portal";

let db: PGlite;
let portal: FakePortal;
let handle: string;
const staff = { name: "Ada", username: "ada", email: "ada@example.test", role: "HR Officer" };
const list = [{ branchId: 2, branchName: "Cainta Branch", branchType: "Store", isActive: true }];
let posAnswer: () => Promise<unknown>;
const workplaces = (session = handle) => workplacesFor(session, db, { branches: () => posAnswer() });

beforeEach(async () => {
  db = new PGlite();
  for (const fixture of ["careers-job-postings.sql", "careers-applications.sql"]) await db.exec(await readFile(new URL(`./fixtures/${fixture}`, import.meta.url), "utf8"));
  await db.exec(`CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text, email text)`);
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter(n => n.endsWith(".sql")).sort()) await db.exec(await readFile(new URL(name, directory), "utf8"));
  portal = new FakePortal();
  handle = portal.signIn(staff, ["Employee Information"]);
  vi.stubGlobal("fetch", portalFetch(portal));
  vi.stubEnv("PORTAL_URL", FAKE_PORTAL_URL);
  vi.stubEnv("PORTAL_SYSTEM_NAME", FAKE_SYSTEM);
  vi.stubEnv("PORTAL_SYSTEM_SECRET", FAKE_SECRET);
  vi.stubEnv("HRMS_DEV_BYPASS", "");
  posAnswer = async () => ({ generatedAt: "2026-12-08T06:30:00Z", branches: list });
});
afterEach(async () => { await db.close(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const reason = async (run: Promise<unknown>) => run.then(() => null, (error) => (error as WorkplaceError).reason);

it("refuses Staff without the Employee Information Module", async () => {
  const other = portal.signIn({ ...staff, username: "bo", email: "bo@example.test" }, ["Attendance"]);
  expect(await reason(workplaces(other).list())).toBe("denied");
  expect(await reason(workplaces(other).createSite("Main kitchen"))).toBe("denied");
});

it("reads the POS list once, applies it, and lists POS rows beside HRMS sites with employee counts", async () => {
  await workplaces().createSite("Main kitchen");
  expect(await workplaces().refreshFromPos()).toEqual({ ok: true, summary: { added: 1, renamed: 0, closed: 0, reopened: 0 } });
  expect(await workplaces().list()).toEqual([
    { id: 2, name: "Cainta Branch", source: "pos", type: "Store", isActive: true, employees: 0, syncedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/) },
    { id: 1, name: "Main kitchen", source: "hrms", type: null, isActive: true, employees: 0, syncedAt: null }]);
});

it("keeps the stored list and says why when the POS is down, slow, not set up or sends a bad list", async () => {
  await workplaces().refreshFromPos();
  posAnswer = async () => { throw new PosReadError("unreachable", [], "timeout"); };
  expect(await workplaces().refreshFromPos()).toEqual({ ok: false, reason: "unreachable" });
  posAnswer = async () => { throw new PosReadError("not-configured"); };
  expect(await workplaces().refreshFromPos()).toEqual({ ok: false, reason: "not-configured" });
  posAnswer = async () => ({ branches: [{ branchId: 0 }] });
  expect(await workplaces().refreshFromPos()).toEqual({ ok: false, reason: "rejected" });
  expect(await workplaces().list()).toHaveLength(1);
});

it("adds, renames, closes and reopens an HRMS site, each audited with ids only", async () => {
  const id = await workplaces().createSite("  Main   kitchen ");
  expect((await workplaces().list())[0].name).toBe("Main kitchen");
  await workplaces().renameSite(id, "Central kitchen");
  await workplaces().setSiteActive(id, false);
  await workplaces().setSiteActive(id, true);
  const actions = (await db.query<{ payload: { action: string; metadata: Record<string, unknown> } }>(`SELECT payload FROM hrms_audit_outbox ORDER BY id`)).rows.map(r => r.payload);
  expect(actions.map(a => a.action).sort()).toEqual(["workplace.closed", "workplace.created", "workplace.renamed", "workplace.reopened"]);
  expect(JSON.stringify(actions)).not.toMatch(/kitchen/i);
});

it("refuses a taken name, a bad name and an edit to a POS workplace", async () => {
  await workplaces().refreshFromPos();
  const siteId = await workplaces().createSite("Main kitchen");
  expect(await reason(workplaces().createSite("main  KITCHEN"))).toBe("name-taken");
  expect(await reason(workplaces().createSite("Cainta Branch"))).toBe("name-taken");
  expect(await reason(workplaces().createSite("<script>"))).toBe("validation");
  expect(await reason(workplaces().createSite(""))).toBe("validation");
  expect(await reason(workplaces().renameSite(siteId, "Main kitchen 2"))).toBeNull();
  const posId = (await workplaces().list()).find(w => w.source === "pos")!.id;
  expect(await reason(workplaces().renameSite(posId, "Hacked"))).toBe("managed-in-pos");
  expect(await reason(workplaces().setSiteActive(posId, false))).toBe("managed-in-pos");
  expect(await reason(workplaces().renameSite(999, "Nope"))).toBe("not-found");
});

it("renaming a site updates its Employees without writing employment history", async () => {
  const id = await workplaces().createSite("Main kitchen");
  await db.exec(`INSERT INTO hrms_offers (application_id,monthly_salary,start_date,employment_type,schedule,probation,reports_to,branch,created_by_name,workplace_id)
    VALUES (-1,19000,'2026-01-01','Full-time','Mon-Fri','6 months','Liza','Main kitchen','Ada',${id});
    INSERT INTO hrms_employees (employee_number,offer_id,application_id,full_name,email,position,branch,start_date,monthly_salary,employment_type,schedule,probation,reports_to,hired_by_name,workplace_id)
    VALUES ('BR-EMP-0001',1,-1,'Cook','c@example.test','Cook','Main kitchen','2026-01-01',19000,'Full-time','Mon-Fri','6 months','Liza','Ada',${id})`);
  await workplaces().renameSite(id, "Central kitchen");
  expect((await db.query(`SELECT branch FROM hrms_employees`)).rows).toEqual([{ branch: "Central kitchen" }]);
  expect((await db.query(`SELECT 1 FROM hrms_employee_history WHERE kind = 'Changed'`)).rows).toEqual([]);
});
