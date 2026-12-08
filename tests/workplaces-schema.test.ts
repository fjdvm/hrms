import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, expect, it } from "vitest";

let db: PGlite;

beforeEach(async () => {
  db = new PGlite();
  for (const fixture of ["careers-job-postings.sql", "careers-applications.sql"]) {
    await db.exec(await readFile(new URL(`./fixtures/${fixture}`, import.meta.url), "utf8"));
  }
  await db.exec(`CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text, email text)`);
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter(n => n.endsWith(".sql")).sort()) {
    await db.exec(await readFile(new URL(name, directory), "utf8"));
  }
  await db.exec(`INSERT INTO hrms_workplaces (name,source,pos_branch_id,pos_branch_type) VALUES ('Antipolo Store Branch','pos',2,'Store');
    INSERT INTO hrms_workplaces (name,source) VALUES ('Main kitchen','hrms');
    INSERT INTO hrms_offers (application_id,monthly_salary,start_date,employment_type,schedule,probation,reports_to,branch,created_by_name)
    VALUES (-1,19000,'2026-01-01','Full-time','Mon-Fri','6 months','Liza','Antipolo Store Branch','Ada');
    INSERT INTO hrms_employees (employee_number,offer_id,application_id,full_name,email,position,branch,start_date,monthly_salary,employment_type,schedule,probation,reports_to,hired_by_name,workplace_id)
    VALUES ('BR-EMP-0001',1,-1,'Dandasan','d@example.test','Cashier','Antipolo Store Branch','2026-01-01',19000,'Full-time','Mon-Fri','6 months','Liza','Ada',1);`);
});
afterEach(async () => { await db.close(); });

const history = async () => (await db.query<{ field: string; new_value: unknown }>(`SELECT field,new_value FROM hrms_employee_history WHERE kind='Changed' ORDER BY id`)).rows;

it("keeps a POS workplace only with a POS branch id, and an HRMS one without", async () => {
  await expect(db.exec(`INSERT INTO hrms_workplaces (name,source) VALUES ('Ghost','pos')`)).rejects.toThrow();
  await expect(db.exec(`INSERT INTO hrms_workplaces (name,source,pos_branch_id) VALUES ('Ghost','hrms',9)`)).rejects.toThrow();
});

it("refuses two workplaces whose names differ only by case or spacing", async () => {
  await expect(db.exec(`INSERT INTO hrms_workplaces (name,source) VALUES ('  main KITCHEN ','hrms')`)).rejects.toThrow();
});

it("logs a transfer once, as a branch change, and not the workplace id", async () => {
  await db.exec(`UPDATE hrms_employees SET branch='Main kitchen', workplace_id=2`);
  expect(await history()).toEqual([{ field: "branch", new_value: "Main kitchen" }]);
});

it("logs nothing for a rename driven by the POS sync", async () => {
  await db.exec(`BEGIN; SELECT set_config('hrms.workplace_sync','on',true); UPDATE hrms_employees SET branch='Antipolo Branch'; COMMIT;`);
  expect(await history()).toEqual([]);
  expect((await db.query(`SELECT 1 FROM hrms_employee_audit WHERE field='branch'`)).rows).toHaveLength(0);
});
