import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, expect, it } from "vitest";
import { cardRowsFor, dashboardLayoutFor, dashboardRange, type DashboardSummary } from "@/lib/dashboard";
import type { BranchDistributionData } from "@/lib/dashboard-branches";
import { dashboardSummaryFor } from "@/lib/dashboard-data";
import { employeeCountsSummary } from "@/lib/dashboard-employee-counts";

const NOW = new Date("2026-10-28T12:05:00Z");
const RANGE = dashboardRange("this-month", NOW);

let db: PGlite;

beforeEach(async () => {
  db = new PGlite();
  await db.exec(await readFile(new URL("./fixtures/careers-job-postings.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("./fixtures/careers-applications.sql", import.meta.url), "utf8"));
  await db.exec("CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text NOT NULL, email text NOT NULL UNIQUE)");
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter((name) => name.endsWith(".sql")).sort()) {
    await db.exec(await readFile(new URL(name, directory), "utf8"));
  }
  await db.exec('CREATE SCHEMA neon_auth; CREATE TABLE neon_auth."user" (id text PRIMARY KEY);');
  await db.exec("ALTER TABLE hrms_employees DROP CONSTRAINT hrms_employees_offer_id_fkey");
});

afterEach(() => db.close());

async function employee(n: number, status: string, branch = "Antipolo") {
  await db.query(
    `INSERT INTO hrms_employees (employee_number, offer_id, application_id, full_name, email, position, branch, start_date, monthly_salary, employment_type, schedule, probation, reports_to, status, hired_by_name)
     VALUES ('E' || $1::text, $1::int, $1::int, 'Name', 'n@example.com', 'Cashier', $3, '2026-10-01', 1, 'Full-time', 's', 'p', 'r', $2, 'HR')`,
    [n, status, branch],
  );
}

const totalCard = async (permitted: string[]) =>
  cardRowsFor(permitted, await dashboardSummaryFor(permitted, RANGE, NOW, db), RANGE).flat().find((c) => c.label === "Total Employee");

it("counts started (Probationary, Regular) and Onboarding Employee records, with how many are Onboarding", async () => {
  await employee(1, "Regular");
  await employee(2, "Regular");
  await employee(3, "Onboarding");
  expect(await employeeCountsSummary(db)).toEqual({ total: 3, onboarding: 1, branches: [{ branch: "Antipolo", count: 3 }] });
  expect(await totalCard(["/dashboard", "/employee-information"])).toMatchObject({ figure: "3", caption: "1 onboarding" });
});

it("counts only started Employees with none onboarding", async () => {
  await employee(1, "Regular");
  expect(await totalCard(["/dashboard", "/employee-information"])).toMatchObject({ figure: "1", caption: "0 onboarding" });
});

it("leaves out people who resigned, were terminated or went AWOL, and counts Probationary like Regular", async () => {
  await employee(1, "Probationary");
  await employee(2, "Resigned");
  await employee(3, "Terminated");
  await employee(4, "AWOL");
  await employee(5, "Onboarding");
  expect(await employeeCountsSummary(db)).toEqual({ total: 2, onboarding: 1, branches: [{ branch: "Antipolo", count: 2 }] });
});

it("counts no Employee as zero and keeps the card at Nothing to show yet", async () => {
  expect(await employeeCountsSummary(db)).toEqual({ total: 0, onboarding: 0, branches: [] });
  expect(await totalCard(["/dashboard", "/employee-information"])).toMatchObject({ figure: null, caption: null });
});

it("reads the Employee counts only for Staff who hold Employee Information", async () => {
  await employee(1, "Regular");
  expect((await dashboardSummaryFor(["/dashboard"], RANGE, NOW, db)).employeeCounts).toBeUndefined();
  expect(await totalCard(["/dashboard"])).toBeUndefined();
});

const layoutWidget = (summary: DashboardSummary) =>
  dashboardLayoutFor(["/dashboard", "/employee-information"], summary, RANGE, NOW).rows.flat().find((w) => w.id === "branch-distribution")?.data as BranchDistributionData | null | undefined ?? null;

const slices = async () => {
  const summary = await dashboardSummaryFor(["/dashboard", "/employee-information"], RANGE, NOW, db);
  return layoutWidget(summary);
};

it("counts Employees per Branch, started and Onboarding alike, adding up to Total Employee, and leaves out a Branch with none", async () => {
  await employee(1, "Regular", "Main Branch");
  await employee(2, "Onboarding", "Main Branch");
  await employee(3, "Regular", "Antipolo");
  const summary = await dashboardSummaryFor(["/dashboard", "/employee-information"], RANGE, NOW, db);
  expect(summary.employeeCounts).toEqual({ total: 3, onboarding: 1, branches: [{ branch: "Antipolo", count: 1 }, { branch: "Main Branch", count: 2 }] });
  const data = (await slices())!;
  expect(data).toEqual({ headline: "Main Branch has the most Employees", slices: [{ branch: "Main Branch", count: 2 }, { branch: "Antipolo", count: 1 }] });
  expect(data.slices.reduce((sum, s) => sum + s.count, 0)).toBe(summary.employeeCounts!.total);
});

it("shows no Branch Distribution for an empty company", async () => {
  expect(await slices()).toBeNull();
});
