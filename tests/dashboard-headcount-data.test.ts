import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, expect, it } from "vitest";
import { dashboardRange, widgetFor } from "@/lib/dashboard";
import { dashboardSummaryFor } from "@/lib/dashboard-data";
import type { HeadcountTrendData } from "@/lib/dashboard-headcount";

const NOW = new Date("2026-10-28T12:05:00Z");
const EMPLOYEE_INFORMATION = ["/dashboard", "/employee-information"];

let db: PGlite;

beforeEach(async () => {
  db = new PGlite();
  await db.exec(await readFile(new URL("./fixtures/careers-job-postings.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("./fixtures/careers-applications.sql", import.meta.url), "utf8"));
  await db.exec("CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text NOT NULL, email text NOT NULL UNIQUE)");
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter((n) => n.endsWith(".sql")).sort()) await db.exec(await readFile(new URL(name, directory), "utf8"));
  await db.exec('CREATE SCHEMA neon_auth; CREATE TABLE neon_auth."user" (id text PRIMARY KEY);');
  await db.exec("ALTER TABLE hrms_employees DROP CONSTRAINT hrms_employees_offer_id_fkey");
});

afterEach(() => db.close());

let next = 0;
async function employee(startDate: string, status = "Regular") {
  next += 1;
  await db.query(
    `INSERT INTO hrms_employees (employee_number, offer_id, application_id, full_name, email, position, branch, start_date, monthly_salary, employment_type, schedule, probation, reports_to, status, hired_by_name)
     VALUES ('E' || $1::text, $1::int, $1::int, 'Name', 'n@example.com', 'Cashier', 'Antipolo', $2::date, 1, 'Full-time', 's', 'p', 'r', $3, 'HR')`,
    [next, startDate, status],
  );
}

const widget = async (pages: string[], rangeId: string) => {
  const range = dashboardRange(rangeId, NOW);
  // Headcount Trend is hidden from the layout, so build it directly as it would be for this Staff member.
  return (widgetFor("headcount-trend", pages, await dashboardSummaryFor(pages, range, NOW, db), NOW)?.data ?? null) as HeadcountTrendData | null;
};

it("counts by start date whatever the status: before the range, joiners inside it, and those starting later", async () => {
  await employee("2026-08-10");
  await employee("2026-09-30");
  await employee("2026-10-01", "Onboarding");
  await employee("2026-10-28");
  await employee("2026-10-29", "Onboarding");
  await employee("2026-11-05", "Onboarding");
  const data = (await widget(EMPLOYEE_INFORMATION, "this-month"))!;
  expect(data).toMatchObject({ starting: 2, startingNote: "Before 1 Oct", joiners: 2, ending: 4, net: 2, endingNote: "2 starting later", headline: "Headcount grew by 2 this month." });
  // Each month counts everyone started by its last day, the current month by today.
  expect(data.bars.map((b) => [b.label, b.total])).toEqual([["May", 0], ["Jun", 0], ["Jul", 0], ["Aug", 1], ["Sep", 2], ["Oct", 4]]);
  expect(data.bars.at(-1)!.total).toBe(data.ending);
});

it("reads an empty range as no joiners, not as no data", async () => {
  await employee("2026-08-10");
  const data = (await widget(EMPLOYEE_INFORMATION, "this-month"))!;
  expect(data).toMatchObject({ starting: 1, joiners: 0, ending: 1, net: 0, endingNote: "None starting later", headline: "Headcount held at 1 this month." });
});

it("is Nothing to show yet with no Employee records", async () => {
  expect(await widget(EMPLOYEE_INFORMATION, "this-month")).toBeNull();
});

it("follows the selected range for Staff who can see the selector, and is This month for Staff who cannot", async () => {
  await employee("2026-08-10");
  await employee("2026-10-20");
  const withSelector = [...EMPLOYEE_INFORMATION, "/applicants"];
  expect(await widget(withSelector, "last-30-days")).toMatchObject({ starting: 1, startingNote: "Before 29 Sep", joiners: 1, joinersNote: "Started in the last 30 days" });
  expect(await widget(EMPLOYEE_INFORMATION, "last-30-days")).toMatchObject({ starting: 1, startingNote: "Before 1 Oct", joiners: 1, joinersNote: "Started this month" });
});
