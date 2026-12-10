import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { attendanceFor } from "@/lib/attendance-page";
import { importedLabel, periodLabel } from "@/lib/attendance-format";
import { sidebarFor } from "@/components/layout/sidebar-nav";
import { FakePortal, portalFetch, FAKE_PORTAL_URL, FAKE_SECRET, FAKE_SYSTEM } from "./fake-portal";

let db: PGlite;
let portal: FakePortal;
let handle: string;
const staff = { name: "Ada", username: "ada", email: "ada@example.test", role: "HR Officer" };

beforeEach(async () => {
  db = new PGlite();
  for (const fixture of ["careers-job-postings.sql", "careers-applications.sql"]) await db.exec(await readFile(new URL(`./fixtures/${fixture}`, import.meta.url), "utf8"));
  await db.exec(`CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text, email text)`);
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter((n) => n.endsWith(".sql")).sort()) await db.exec(await readFile(new URL(name, directory), "utf8"));
  portal = new FakePortal();
  handle = portal.signIn(staff, ["Performance"]);
  vi.stubGlobal("fetch", portalFetch(portal));
  vi.stubEnv("PORTAL_URL", FAKE_PORTAL_URL); vi.stubEnv("PORTAL_SYSTEM_NAME", FAKE_SYSTEM); vi.stubEnv("PORTAL_SYSTEM_SECRET", FAKE_SECRET);
  vi.stubEnv("HRMS_DEV_BYPASS", "");
});
afterEach(async () => { await db.close(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

async function hire(count: number, statuses: string[] = []) {
  for (let i = 1; i <= count; i += 1) {
    await db.exec(`INSERT INTO hrms_offers (application_id,monthly_salary,start_date,employment_type,schedule,probation,reports_to,branch,created_by_name)
      VALUES (-${i},19000,'2026-01-01','Full-time','Mon-Fri','6 months','Liza','Cainta','Ada');
      INSERT INTO hrms_employees (employee_number,offer_id,application_id,full_name,email,position,branch,start_date,monthly_salary,employment_type,schedule,probation,reports_to,hired_by_name,status)
      VALUES ('BR-EMP-000${i}',${i},-${i},'Person ${String.fromCharCode(64 + i)}','p${i}@example.test','Cashier','Cainta','2026-01-01',19000,'Full-time','Mon-Fri','6 months','Liza','Ada','${statuses[i - 1] ?? "Regular"}');`);
  }
}

describe("the Attendance page's read", () => {
  it("works before any import exists: no period, no imports, and everyone working is without a Biometric ID", async () => {
    await hire(3);
    const overview = await attendanceFor(handle, db).overview();
    expect(overview).toMatchObject({ latestPeriod: null, imports: [], withBiometricId: 0, working: 3 });
    expect(overview.without.map((e) => e.name)).toEqual(["Person A", "Person B", "Person C"]);
  });

  it("reads the existing import records: file, period and people from the rows held, rows, rejected, who and when (Manila time)", async () => {
    await hire(2);
    await db.exec(`INSERT INTO hrms_performance_imports (file_name,total_rows,usable_rows,rejected_rows,imported_by_id,imported_by_name,imported_at)
      VALUES ('Attendance_Oct_2026.xls',415,403,12,'u1','Ada','2026-11-02T01:05:00Z'), ('All_Report_November_2026.xls',357,351,6,'u1','Ada','2026-12-05T06:41:00Z');
      INSERT INTO hrms_performance_attendance (employee_id,date,time_in,time_out,import_id) VALUES
        (1,'2026-10-01','08:00','17:00',1),(1,'2026-10-31','08:00','17:00',1),(2,'2026-10-15','08:00','17:00',1),
        (1,'2026-11-01','08:00','17:00',2),(1,'2026-11-27','08:00','17:00',2);`);
    const { imports, latestPeriod } = await attendanceFor(handle, db).overview();
    expect(imports.map((i) => i.fileName)).toEqual(["All_Report_November_2026.xls", "Attendance_Oct_2026.xls"]);
    expect(imports[0]).toMatchObject({ from: "2026-11-01", to: "2026-11-27", people: 1, rows: 351, rejected: 6, importedByName: "Ada", importedAt: "2026-12-05 14:41" });
    expect(imports[1]).toMatchObject({ from: "2026-10-01", to: "2026-10-31", people: 2, rows: 403, rejected: 12, importedAt: "2026-11-02 09:05" });
    expect(latestPeriod).toEqual({ from: "2026-11-01", to: "2026-11-27" });
  });

  it("counts only working Employees, and lists those still without a Biometric ID", async () => {
    await hire(4, ["Regular", "Probationary", "Resigned", "Onboarding"]);
    await db.exec(`UPDATE hrms_employees SET biometric_id = '15' WHERE id = 1; UPDATE hrms_employees SET biometric_id = '16' WHERE id = 3`);
    const overview = await attendanceFor(handle, db).overview();
    expect(overview).toMatchObject({ withBiometricId: 1, working: 2 });
    expect(overview.without.map((e) => e.name)).toEqual(["Person B"]);
  });

  it("is refused without the Performance Module, for an unknown session and while the Portal is down, and reads nothing", async () => {
    const other = portal.signIn(staff, ["Training"]);
    await expect(attendanceFor(other, db).overview()).rejects.toMatchObject({ reason: "denied" });
    await expect(attendanceFor("unknown", db).overview()).rejects.toMatchObject({ reason: "invalid" });
    portal.unavailable = true;
    await expect(attendanceFor(handle, db).overview()).rejects.toMatchObject({ reason: "unavailable" });
  });
});

describe("labels", () => {
  it("writes a period with both months only when it crosses one, and a dash for a missing date", () => {
    expect(periodLabel("2026-11-01", "2026-11-27")).toBe("1 – 27 Nov");
    expect(periodLabel("2026-11-01", "2026-11-27", true)).toBe("1 – 27 Nov 2026");
    expect(periodLabel("2026-10-28", "2026-11-27", true)).toBe("28 Oct – 27 Nov 2026");
    expect(periodLabel("2026-11-05", "2026-11-05")).toBe("5 Nov");
    expect(periodLabel("2025-12-20", "2026-01-10")).toBe("20 Dec 2025 – 10 Jan 2026");
    expect(periodLabel(null, null)).toBe("—");
    expect(periodLabel("nope", "2026-11-05")).toBe("—");
  });

  it("writes the import time as day, month, 12-hour time", () => {
    expect(importedLabel("2026-12-05 14:41")).toBe("5 Dec, 2:41 PM");
    expect(importedLabel("2026-11-02 09:05")).toBe("2 Nov, 9:05 AM");
    expect(importedLabel("2026-11-02 00:07")).toBe("2 Nov, 12:07 AM");
    expect(importedLabel("2026-11-02 12:00")).toBe("2 Nov, 12:00 PM");
    expect(importedLabel("bad")).toBe("—");
  });
});

describe("the sidebar", () => {
  it("puts Attendance under Performance for Staff who hold the Performance Module, and nowhere for those who do not", () => {
    const performance = sidebarFor(["/employee-information", "/performance"]).find((s) => s.label === "PERFORMANCE");
    expect(performance?.items.map((i) => i.name)).toEqual(["Performance", "Attendance"]);
    expect(sidebarFor(["/employee-information"]).flatMap((s) => s.items.map((i) => i.name))).not.toContain("Attendance");
    expect(sidebarFor(["/performance"]).map((s) => s.label)).toEqual(["PERFORMANCE"]);
  });
});
