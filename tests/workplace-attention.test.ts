import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { needsAttentionRows } from "@/lib/dashboard";
import { needsAttentionSummary } from "@/lib/dashboard-data";

let db: PGlite;
const NOON = new Date("2026-12-07T04:00:00Z");
const view = async (pages: string[]) => {
  const summary = await needsAttentionSummary(NOON, db);
  return needsAttentionRows({ needsAttention: summary } as never, NOON, pages)!.rows.filter((row) => row.id.startsWith("workplace-"));
};

beforeEach(async () => {
  db = new PGlite();
  for (const fixture of ["careers-job-postings.sql", "careers-applications.sql"]) await db.exec(await readFile(new URL(`./fixtures/${fixture}`, import.meta.url), "utf8"));
  await db.exec(`CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text NOT NULL, email text NOT NULL UNIQUE)`);
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter((n) => n.endsWith(".sql")).sort()) await db.exec(await readFile(new URL(name, directory), "utf8"));
  vi.stubEnv("AI_DAILY_BUDGET", "");
  await db.exec(`INSERT INTO hrms_workplaces (name, source) VALUES ('Open Place', 'hrms'); INSERT INTO hrms_workplaces (name, source, is_active) VALUES ('Closed Place', 'hrms', false)`);
  for (const [n, status, offer] of [[1, "Regular", "Draft"], [2, "Resigned", "Sent"], [3, "Regular", "Draft"]] as const) {
    const where = n === 3 ? "Open Place" : "Closed Place";
    await db.exec(`INSERT INTO hrms_offers (application_id,monthly_salary,start_date,employment_type,schedule,probation,reports_to,branch,created_by_name,status,workplace_id)
      VALUES (-${n},19000,'2026-01-01','Full-time','Mon-Fri','6 months','Liza','${where}','Ada','${offer}',(SELECT id FROM hrms_workplaces WHERE name='${where}'));
      INSERT INTO hrms_employees (employee_number,offer_id,application_id,full_name,email,position,branch,start_date,monthly_salary,employment_type,schedule,probation,reports_to,hired_by_name,status,workplace_id)
      VALUES ('BR-EMP-000${n}',${n},-${n},'Person ${n}','p${n}@example.test','Cashier','${where}','2026-01-01',19000,'Full-time','Mon-Fri','6 months','Liza','Ada','${status}',(SELECT id FROM hrms_workplaces WHERE name='${where}'))`);
  }
  for (const [id, status, where] of [["p-open", "open", "Closed Place"], ["p-closed", "closed", "Closed Place"], ["p-fine", "open", "Open Place"]]) {
    await db.exec(`INSERT INTO job_postings (id,title,department,description,requirements,employment_type,location,required_documents,screening_criteria,status,workplace_id)
      VALUES ('${id}','Cashier','Retail','','','Full time','${where}','[]','[]','${status}',(SELECT id FROM hrms_workplaces WHERE name='${where}'))`);
  }
});
afterEach(async () => { await db.close(); vi.unstubAllEnvs(); });

it("counts only working Employees, Draft Offers and Open postings at a closed workplace, each for its own Module", async () => {
  const all = await view(["/applicants", "/offers", "/employee-information", "/job-postings"]);
  expect(all.map((row) => [row.id, row.count, row.href])).toEqual([
    ["workplace-employees", 1, "/employee-information"], ["workplace-offers", 1, expect.stringContaining("/offers")], ["workplace-postings", 1, "/job-postings"]]);
  expect((await view(["/offers"])).map((row) => row.id)).toEqual(["workplace-offers"]);
  expect((await view(["/applicants"])).map((row) => row.id)).toEqual([]);
});

it("adds nothing once the workplace is open again", async () => {
  await db.exec(`UPDATE hrms_workplaces SET is_active = true`);
  expect(await view(["/applicants", "/offers", "/employee-information", "/job-postings"])).toEqual([]);
});

it("flags a working Employee whose latest POS sale was at another branch, and clears when sales return to their workplace", async () => {
  await db.exec(`INSERT INTO hrms_workplaces (name, source, pos_branch_id, pos_branch_type) VALUES ('Store A', 'pos', 5, 'Store'), ('Store B', 'pos', 6, 'Store');
    UPDATE hrms_employees SET workplace_id = (SELECT id FROM hrms_workplaces WHERE name = 'Store A') WHERE employee_number = 'BR-EMP-0003';
    INSERT INTO hrms_pos_account_links (portal_user_id, employee_id, linked_by_id, linked_by_name) VALUES ('u-3', (SELECT id FROM hrms_employees WHERE employee_number = 'BR-EMP-0003'), 'u', 'U');
    INSERT INTO hrms_pos_imports (range_from, range_to, days, orders, net_sales, unlinked_accounts, imported_by_id, imported_by_name, imported_at) VALUES ('2026-11-20', '2026-12-05', 0, 0, 0, 0, 'u', 'U', '2026-12-06T01:00:00Z')`);
  const sell = (location: number, date: string) => db.query(`INSERT INTO hrms_pos_sales_daily VALUES ('u-3', $1, $2, 1, 100, 0, 100, (SELECT max(id) FROM hrms_pos_imports))`, [location, date]);
  await sell(5, "2026-12-01"); await sell(6, "2026-12-04");
  const flag = async () => (await view(["/employee-information"])).filter((row) => row.id === "workplace-sales").map((row) => [row.count, row.href]);
  expect(await flag()).toEqual([[1, "/employee-information"]]);
  await sell(5, "2026-12-05");
  expect(await flag()).toEqual([]);
  await db.exec(`DELETE FROM hrms_pos_sales_daily WHERE location_id = 5; UPDATE hrms_pos_sales_daily SET business_date = '2026-10-01'`);
  expect(await flag()).toEqual([]);
});
