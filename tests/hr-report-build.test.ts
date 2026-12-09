import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { buildHrReport } from "@/lib/hr-report/build";
import { dashboardRange } from "@/lib/dashboard";

let db: PGlite;
const staff = { name: "Ada", username: "ada", email: "ada@example.test", role: "HRMS Manager" };
const NOW = new Date("2026-10-28T12:05:00Z");
const ALL = ["/job-postings", "/applicants", "/interviews", "/offers", "/employee-information", "/employee-onboarding", "/performance", "/training", "/attendance", "/dashboard"];

beforeEach(async () => {
  db = new PGlite();
  for (const fixture of ["careers-job-postings.sql", "careers-applications.sql"]) await db.exec(await readFile(new URL(`./fixtures/${fixture}`, import.meta.url), "utf8"));
  await db.exec("CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text, email text)");
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter((name) => name.endsWith(".sql")).sort()) await db.exec(await readFile(new URL(name, directory), "utf8"));
  await db.exec(`INSERT INTO job_postings (id,title,department,description,requirements,employment_type,location,required_documents,screening_criteria,status,openings)
    VALUES ('posting','Cashier','Retail','','','Full time','Manila','[]','[]','open',3);
    INSERT INTO applicant_profiles VALUES ('one','One','one@example.test'),('two','Two','two@example.test');
    INSERT INTO applications (applicant_id,job_posting_id,reference_number,status,profile_snapshot,documents_snapshot,consented_at,created_at)
    VALUES ('one','posting','R1','Received','{"fullName":"One"}','[]','2026-10-05T00:00:00Z','2026-10-05T00:00:00Z'),
           ('two','posting','R2','Received','{"fullName":"Two"}','[]','2026-09-05T00:00:00Z','2026-09-05T00:00:00Z')`);
});
afterEach(async () => { vi.restoreAllMocks(); await db.close(); });

const build = (pages: string[]) => buildHrReport({ staff, pages, range: dashboardRange("this-month", NOW), now: NOW, db: db as never });

it("builds only the sections of the held Modules, numbered without gaps, with the notes for those Modules", async () => {
  const report = await build(["/job-postings", "/applicants", "/dashboard"]);
  expect(report.sections.map((section) => section.id)).toEqual(report.sections.map((_, i) => `s${i + 1}`));
  expect(report.includes).toEqual(expect.arrayContaining(["Job Postings", "Applications"]));
  expect(report.includes).not.toContain("Training");
  expect(report.sections.some((section) => section.module === "Training")).toBe(false);
  expect(report.notes.some((note) => note.includes("Training is held"))).toBe(false);
  expect(report.preparedBy).toBe("Ada");
});

it("compares the range with the Previous period and counts the Applications received in each", async () => {
  const report = await build(["/applicants", "/dashboard"]);
  const received = report.sections.flatMap((section) => section.metrics).find((m) => /received/i.test(m.label));
  expect(received).toMatchObject({ current: 1, previous: 1 });
});

it("builds every Module's section for a Staff member who holds them all, and carries counts only", async () => {
  const report = await build(ALL);
  expect(report.sections.length).toBeGreaterThanOrEqual(9);
  expect(JSON.stringify(report)).not.toMatch(/one@example\.test|two@example\.test/);
});

it("fails the whole report when any one section cannot be read", async () => {
  const real = db.query.bind(db);
  vi.spyOn(db, "query").mockImplementation((async (sql: string, values?: unknown[]) => {
    if (sql.includes("hrms_application_interviews")) throw new Error("interviews unreadable");
    return real(sql, values as never);
  }) as never);
  await expect(build(ALL)).rejects.toThrow("interviews unreadable");
  // The other readers are still running when the first one fails; let them finish before the database closes.
  await new Promise((resolve) => setTimeout(resolve, 4000));
});
