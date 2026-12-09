import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { applyPosBranches } from "@/lib/workplaces/apply-pos-branches";
import { applyPosStaffMove, manilaDay, type PosStaffMove } from "@/lib/workplaces/pos-staff-move";

let db: PGlite;

beforeEach(async () => {
  db = new PGlite();
  for (const fixture of ["careers-job-postings.sql", "careers-applications.sql"]) await db.exec(await readFile(new URL(`./fixtures/${fixture}`, import.meta.url), "utf8"));
  await db.exec(`CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text, email text)`);
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter(n => n.endsWith(".sql")).sort()) await db.exec(await readFile(new URL(name, directory), "utf8"));
  vi.stubEnv("AUDIT_LOGS_URL", "");
  await applyPosBranches(db, [
    { branchId: 2, branchName: "Cainta Branch", branchType: "Store", isActive: true },
    { branchId: 5, branchName: "Antipolo Branch", branchType: "Store", isActive: true },
    { branchId: 7, branchName: "SM Bazaar", branchType: "Bazaar", isActive: false },
  ], "read");
  await db.exec(`INSERT INTO hrms_offers (application_id,monthly_salary,start_date,employment_type,schedule,probation,reports_to,branch,created_by_name,workplace_id,status)
    VALUES (-1,19000,'2026-01-01','Full-time','Mon-Fri','6 months','Liza','Cainta Branch','Ada',1,'Accepted');
    INSERT INTO hrms_employees (employee_number,offer_id,application_id,full_name,email,position,branch,start_date,monthly_salary,employment_type,schedule,probation,reports_to,hired_by_name,workplace_id,status)
    VALUES ('BR-EMP-0001',1,-1,'Ben Cruz','b@example.test','Cashier','Cainta Branch','2026-01-01',19000,'Full-time','Mon-Fri','6 months','Liza','Ada',1,'Regular');
    INSERT INTO hrms_pos_account_links (portal_user_id, employee_id, linked_by_id, linked_by_name) VALUES ('u-ben', 1, 'u', 'U')`);
});
afterEach(async () => { await db.close(); vi.unstubAllEnvs(); });

const rows = async (sql: string) => (await db.query<Record<string, unknown>>(sql)).rows;
const move = (over: Partial<PosStaffMove> = {}): PosStaffMove => ({ portalUserId: "u-ben", branchId: 5, previousBranchId: 2, assignedAt: "2026-12-09T17:30:00Z", ...over });

it("moves the linked Employee to the POS branch's workplace, with employment history by POS dated the Manila day", async () => {
  expect(await applyPosStaffMove(db, move())).toBe("moved");
  expect(await rows(`SELECT branch, workplace_id FROM hrms_employees`)).toEqual([{ branch: "Antipolo Branch", workplace_id: 2 }]);
  const history = await rows(`SELECT actor_name, field, old_value, new_value, effective_date::text AS day FROM hrms_employee_history WHERE kind = 'Changed'`);
  expect(history).toEqual([{ actor_name: "POS", field: "branch", old_value: "Cainta Branch", new_value: "Antipolo Branch", day: "2026-12-10" }]);
  expect(await rows(`SELECT actor_id, actor_name FROM hrms_employee_audit WHERE field = 'branch'`)).toEqual([{ actor_id: "pos", actor_name: "POS" }]);
});

it("the same move again changes nothing and writes no second entry", async () => {
  await applyPosStaffMove(db, move());
  expect(await applyPosStaffMove(db, move())).toBe("unchanged");
  expect(await rows(`SELECT 1 FROM hrms_employee_history WHERE kind = 'Changed'`)).toHaveLength(1);
});

it("changes nothing for an unlinked account, an unknown or closed branch, or someone who has left", async () => {
  expect(await applyPosStaffMove(db, move({ portalUserId: "u-nobody" }))).toBe("not-linked");
  expect(await applyPosStaffMove(db, move({ branchId: 99 }))).toBe("unknown-workplace");
  expect(await applyPosStaffMove(db, move({ branchId: 7 }))).toBe("closed-workplace");
  await db.exec(`UPDATE hrms_pos_account_links SET unlinked_at = now(), unlinked_by_id = 'u', unlinked_by_name = 'U', unlink_reason = 'Wrong person linked'`);
  expect(await applyPosStaffMove(db, move())).toBe("not-linked");
  await db.exec(`INSERT INTO hrms_pos_account_links (portal_user_id, employee_id, linked_by_id, linked_by_name) VALUES ('u-ben', 1, 'u', 'U'); UPDATE hrms_employees SET status = 'Resigned'`);
  expect(await applyPosStaffMove(db, move())).toBe("not-working");
  expect(await rows(`SELECT branch, workplace_id FROM hrms_employees`)).toEqual([{ branch: "Cainta Branch", workplace_id: 1 }]);
  expect(await rows(`SELECT 1 FROM hrms_employee_history WHERE kind = 'Changed' AND field = 'branch'`)).toEqual([]);
});

it("moves only a Cashier: any other position stays where HR put them, with no history", async () => {
  await db.exec(`UPDATE hrms_employees SET position = 'HRMS Manager'`);
  expect(await applyPosStaffMove(db, move())).toBe("not-cashier");
  await db.exec(`UPDATE hrms_employees SET position = 'POS Manager'`);
  expect(await applyPosStaffMove(db, move())).toBe("not-cashier");
  expect(await rows(`SELECT branch, workplace_id FROM hrms_employees`)).toEqual([{ branch: "Cainta Branch", workplace_id: 1 }]);
  expect(await rows(`SELECT 1 FROM hrms_employee_history WHERE kind = 'Changed' AND field = 'branch'`)).toEqual([]);
  await db.exec(`UPDATE hrms_employees SET position = '  cashier '`);
  expect(await applyPosStaffMove(db, move())).toBe("moved");
});

it("dates the change on the Manila day", () => {
  expect(manilaDay("2026-12-09T15:59:00Z")).toBe("2026-12-09");
  expect(manilaDay("2026-12-09T16:00:00Z")).toBe("2026-12-10");
});
