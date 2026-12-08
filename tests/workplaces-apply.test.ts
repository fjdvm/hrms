import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { applyPosBranches, WorkplaceNameClash } from "@/lib/workplaces/apply-pos-branches";
import { parsePosBranches, PosBranchListError, type PosBranch } from "@/lib/workplaces/pos-branches";
import { HRMS_WORKPLACE_ACTIONS } from "@/lib/audit-catalog";

let db: PGlite;
const store = (branchId: number, branchName: string, isActive = true, branchType: string = "Store"): PosBranch => ({ branchId, branchName, branchType, isActive }) as PosBranch;

beforeEach(async () => {
  db = new PGlite();
  for (const fixture of ["careers-job-postings.sql", "careers-applications.sql"]) await db.exec(await readFile(new URL(`./fixtures/${fixture}`, import.meta.url), "utf8"));
  await db.exec(`CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text, email text)`);
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter(n => n.endsWith(".sql")).sort()) await db.exec(await readFile(new URL(name, directory), "utf8"));
  vi.stubEnv("AUDIT_LOGS_URL", "");
});
afterEach(async () => { await db.close(); vi.unstubAllEnvs(); });

const rows = async (sql: string) => (await db.query<Record<string, unknown>>(sql)).rows;
const outbox = async () => (await rows(`SELECT payload FROM hrms_audit_outbox ORDER BY id`)).map(r => r.payload as { action: string; metadata: Record<string, unknown> });

async function employeeAt(workplace: number, name: string, offerStatus = "Draft") {
  await db.exec(`INSERT INTO hrms_offers (application_id,monthly_salary,start_date,employment_type,schedule,probation,reports_to,branch,created_by_name,workplace_id,status)
    VALUES (-1,19000,'2026-01-01','Full-time','Mon-Fri','6 months','Liza','${name}','Ada',${workplace},'${offerStatus}');
    INSERT INTO hrms_employees (employee_number,offer_id,application_id,full_name,email,position,branch,start_date,monthly_salary,employment_type,schedule,probation,reports_to,hired_by_name,workplace_id)
    VALUES ('BR-EMP-0001',1,-1,'Dandasan','d@example.test','Cashier','${name}','2026-01-01',19000,'Full-time','Mon-Fri','6 months','Liza','Ada',${workplace})`);
}

it("adds POS branches and audits one event with counts only", async () => {
  expect(await applyPosBranches(db, [store(2, "Cainta Branch"), store(7, "SM Bazaar", false, "Bazaar")], "read")).toEqual({ added: 2, renamed: 0, closed: 0, reopened: 0 });
  expect(await rows(`SELECT name,source,pos_branch_id,pos_branch_type,is_active FROM hrms_workplaces ORDER BY pos_branch_id`)).toEqual([
    { name: "Cainta Branch", source: "pos", pos_branch_id: 2, pos_branch_type: "Store", is_active: true },
    { name: "SM Bazaar", source: "pos", pos_branch_id: 7, pos_branch_type: "Bazaar", is_active: false }]);
  const events = await outbox();
  expect(events).toHaveLength(1);
  expect(events[0]).toMatchObject({ action: "workplaces.synced_from_pos", metadata: { source: "read", added_count: 2, renamed_count: 0 } });
  expect(HRMS_WORKPLACE_ACTIONS).toContain(events[0].action);
  expect(JSON.stringify(events[0])).not.toContain("Cainta");
});

it("an identical list changes and audits nothing", async () => {
  await applyPosBranches(db, [store(2, "Cainta Branch")], "read");
  await db.exec(`DELETE FROM hrms_audit_outbox`);
  expect(await applyPosBranches(db, [store(2, "Cainta Branch")], "change-call")).toEqual({ added: 0, renamed: 0, closed: 0, reopened: 0 });
  expect(await outbox()).toEqual([]);
});

it("a rename updates linked Employees, Draft Offers and postings, keeps a sent Offer, and writes no employment history", async () => {
  await applyPosBranches(db, [store(2, "Cainta Branch")], "read");
  await employeeAt(1, "Cainta Branch");
  await db.exec(`INSERT INTO hrms_offers (application_id,monthly_salary,start_date,employment_type,schedule,probation,reports_to,branch,created_by_name,workplace_id,status,sent_at)
    VALUES (-2,19000,'2026-01-01','Full-time','Mon-Fri','6 months','Liza','Cainta Branch','Ada',1,'Sent',now())`);
  expect(await applyPosBranches(db, [store(2, "Cainta Mall Branch")], "change-call")).toMatchObject({ renamed: 1 });
  expect((await rows(`SELECT branch FROM hrms_employees`))[0].branch).toBe("Cainta Mall Branch");
  expect((await rows(`SELECT branch,status FROM hrms_offers ORDER BY id`)).map(r => `${r.status}:${r.branch}`)).toEqual(["Draft:Cainta Mall Branch", "Sent:Cainta Branch"]);
  expect(await rows(`SELECT 1 FROM hrms_employee_history WHERE kind = 'Changed'`)).toEqual([]);
  expect(await rows(`SELECT 1 FROM hrms_employee_audit WHERE field = 'branch'`)).toEqual([]);
});

it("closing and reopening keep the employees where they are", async () => {
  await applyPosBranches(db, [store(2, "Cainta Branch")], "read");
  await employeeAt(1, "Cainta Branch");
  expect(await applyPosBranches(db, [store(2, "Cainta Branch", false)], "change-call")).toMatchObject({ closed: 1 });
  expect((await rows(`SELECT w.is_active, e.branch FROM hrms_employees e JOIN hrms_workplaces w ON w.id = e.workplace_id`))[0]).toEqual({ is_active: false, branch: "Cainta Branch" });
  expect(await applyPosBranches(db, [store(2, "Cainta Branch", true)], "read")).toMatchObject({ reopened: 1 });
});

it("never touches an HRMS site and refuses a POS branch that takes its name, saving nothing", async () => {
  await db.exec(`INSERT INTO hrms_workplaces (name,source) VALUES ('Main kitchen','hrms')`);
  await expect(applyPosBranches(db, [store(2, "Cainta Branch"), store(3, "  main KITCHEN")], "read")).rejects.toBeInstanceOf(WorkplaceNameClash);
  expect((await rows(`SELECT name FROM hrms_workplaces`)).map(r => r.name)).toEqual(["Main kitchen"]);
});

it("rejects a whole list with any bad row", () => {
  for (const bad of [null, [store(0, "A")], [store(1, "A"), store(1, "B")], [store(1, "A"), store(2, " a ")], [store(1, "")], [store(1, "x".repeat(101))],
    [store(1, "A", true, "Commissary")], [{ ...store(1, "A"), extra: 1 }], [{ ...store(1, "A"), isActive: "yes" }]]) {
    expect(() => parsePosBranches(bad)).toThrow(PosBranchListError);
  }
  expect(parsePosBranches([store(1, " A ")])).toEqual([store(1, "A")]);
});
