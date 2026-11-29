import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { employeesFor } from "@/lib/employees";
import { initialValues } from "@/lib/employee-edit-form";
import { FakePortal, portalFetch, FAKE_PORTAL_URL, FAKE_SECRET, FAKE_SYSTEM } from "./fake-portal";

let db: PGlite;
let handle: string;
const staff = { name: "Ada", username: "ada", email: "ada@example.test", role: "HR Officer" };

type Options = { probationEnd: string | null; shift?: { start: string; end: string; days: string } | null; schedule?: string };

/** One Employee (with its Offer) with the probation date and shift as given. The database only allows a whole shift or none. */
async function employee(id: number, o: Options) {
  const schedule = o.schedule ?? "Mon-Fri";
  const offer = (await db.query<{ id: number }>(`INSERT INTO hrms_offers (application_id,monthly_salary,start_date,employment_type,schedule,probation,reports_to,branch,created_by_name)
    VALUES ($1,19000,'2026-12-13','Full-time',$2,'6 months','Liza','Cainta','Ada') RETURNING id`, [-id, schedule])).rows[0].id;
  await db.query(`INSERT INTO hrms_employees (employee_number,offer_id,application_id,full_name,email,position,branch,start_date,monthly_salary,employment_type,schedule,probation,reports_to,hired_by_name,probation_end_date,shift_start,shift_end,working_days)
    VALUES ($1,$2,$3,$4,$5,'Cashier','Cainta','2026-12-13',19000,'Full-time',$6,'6 months','Liza','Ada',$7,$8,$9,$10)`,
  [`BR-EMP-${id}`, offer, -id, `Employee ${id}`, `e${id}@example.test`, schedule, o.probationEnd, o.shift?.start ?? null, o.shift?.end ?? null, o.shift?.days ?? null]);
  return (await db.query<{ id: number }>(`SELECT id FROM hrms_employees WHERE employee_number = $1`, [`BR-EMP-${id}`])).rows[0].id;
}

beforeEach(async () => {
  db = new PGlite();
  for (const fixture of ["careers-job-postings.sql", "careers-applications.sql"]) {
    await db.exec(await readFile(new URL(`./fixtures/${fixture}`, import.meta.url), "utf8"));
  }
  await db.exec(`CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text, email text)`);
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter((n) => n.endsWith(".sql")).sort()) await db.exec(await readFile(new URL(name, directory), "utf8"));
  const portal = new FakePortal();
  handle = portal.signIn(staff, ["Employee Information"]);
  vi.stubGlobal("fetch", portalFetch(portal));
  vi.stubEnv("PORTAL_URL", FAKE_PORTAL_URL);
  vi.stubEnv("PORTAL_SYSTEM_NAME", FAKE_SYSTEM);
  vi.stubEnv("PORTAL_SYSTEM_SECRET", FAKE_SECRET);
  vi.stubEnv("HRMS_DEV_BYPASS", "");
  vi.stubEnv("HRMS_EMPLOYEE_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"));
});
afterEach(async () => { await db.close(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const read = (id: number) => employeesFor(handle, db).read(id);

it("gives the card and the edit form the same probation date when one is saved", async () => {
  const id = await employee(1, { probationEnd: "2027-06-13" });
  const detail = await read(id);
  expect(detail.employment.probationEndDate).toBe("2027-06-13");
  expect(initialValues("employment", detail).probationEndDate).toBe("2027-06-13");
});

it("gives both nothing when no probation date is saved, so they cannot disagree", async () => {
  const id = await employee(2, { probationEnd: null });
  const detail = await read(id);
  expect(detail.employment.probationEndDate).toBeNull();
  expect(initialValues("employment", detail).probationEndDate).toBe("");
});

it("returns Work schedule as days and shift hours when the whole shift is set, and keeps the stored text for the form", async () => {
  const id = await employee(3, { probationEnd: null, shift: { start: "06:00", end: "14:00", days: "{1,2,3,4,5,6}" }, schedule: "Mon-Sat, 6 AM-2 PM" });
  const { employment } = await read(id);
  expect(employment.workSchedule).toBe("Mon–Sat · 6:00 AM – 2:00 PM");
  expect(employment.schedule).toBe("Mon-Sat, 6 AM-2 PM");
});

it("returns the stored schedule text as Work schedule when no shift is set", async () => {
  const id = await employee(4, { probationEnd: null });
  expect((await read(id)).employment.workSchedule).toBe("Mon-Fri");
});

it("does not add the Work schedule label to the edit form's values", async () => {
  const id = await employee(5, { probationEnd: null, shift: { start: "08:00", end: "17:00", days: "{1,2,3,4,5}" } });
  const values = initialValues("employment", await read(id));
  expect(values.schedule).toBe("Mon-Fri");
  expect(values).not.toHaveProperty("workSchedule");
});
