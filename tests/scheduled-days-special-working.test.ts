import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { daysOff, isDayOff } from "@/lib/company-calendar";
import { performanceFor } from "@/lib/performance";
import { SCORING_RULES_VERSION } from "@/lib/performance-scoring";
import { FAKE_PORTAL_URL, FAKE_SECRET, FAKE_SYSTEM, FakePortal, portalFetch } from "./fake-portal";

/**
 * November 2026 starts on a Sunday and has 30 days, so it has five Sundays (1, 8, 15, 22, 29). A Mon-Sat Employee is therefore scheduled on 30 - 5 = 25 days,
 * and a Mon-Fri Employee on the 21 weekdays. 14 and 21 Nov are Saturdays, 18 Nov is a Wednesday and 30 Nov is a Monday.
 */
const staff = { id: "u-ada", name: "Ada Okafor", username: "ada", email: "ada@example.test", role: "HR Officer" };
const NOV = { type: "Month", year: 2026, month: 11 } as const;
let db: PGlite;
let handle: string;
let count = 0;
const performance = () => performanceFor(handle, db, () => new Date("2026-11-16T02:00:00Z"));

async function employee(name: string, days: number[]) {
  count += 1;
  const offer = (await db.query<{ id: number }>(`INSERT INTO public.hrms_offers (application_id, status, monthly_salary, start_date, employment_type, schedule, probation, reports_to, branch, created_by_name)
    VALUES ($1, 'Accepted', 19000, '2026-01-05', 'Full-time', 'Mon-Sat', 'None', 'Paolo', 'Cainta branch', 'Ada') RETURNING id`, [count])).rows[0].id;
  const id = (await db.query<{ id: number }>(`INSERT INTO public.hrms_employees (employee_number, offer_id, application_id, full_name, email, position, department, branch, start_date, monthly_salary, employment_type, schedule, probation, reports_to, status, hired_by_name)
    VALUES ($1, $2, $3, $4, $5, 'Branch Cashier', 'Retail', 'Cainta branch', '2026-01-05', 19000, 'Full-time', 'Mon-Sat', 'None', 'Paolo', 'Regular', 'Ada') RETURNING id`,
  [`2026-${String(count).padStart(3, "0")}`, offer, count, name, `${name.split(" ")[0].toLowerCase()}${count}@example.test`])).rows[0].id;
  await db.query(`UPDATE public.hrms_employees SET shift_start = '08:00', shift_end = '17:00', working_days = $2::smallint[] WHERE id = $1`, [id, days]);
  return id;
}
const MON_SAT = [1, 2, 3, 4, 5, 6];
const MON_FRI = [1, 2, 3, 4, 5];
const holiday = (date: string, name: string, kind: string) => performance().addNonWorkingDate({ date, name, type: "Holiday", kind });
async function scheduled(id: number, periodId: number) {
  const schedule = await performance().scheduleFor(id, periodId);
  if (!schedule.scorable) throw new Error("not scorable");
  return schedule.scheduledDays;
}

beforeEach(async () => {
  count = 0;
  db = new PGlite();
  await db.exec(await readFile(new URL("./fixtures/careers-job-postings.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("./fixtures/careers-applications.sql", import.meta.url), "utf8"));
  await db.exec(`CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text NOT NULL, email text NOT NULL UNIQUE)`);
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter((name) => name.endsWith(".sql")).sort()) await db.exec(await readFile(new URL(name, directory), "utf8"));
  await db.exec(`CREATE SCHEMA neon_auth; CREATE TABLE neon_auth."user" (id text PRIMARY KEY);`);
  const portal = new FakePortal();
  handle = portal.signIn(staff, ["Performance"]);
  vi.stubGlobal("fetch", portalFetch(portal));
  vi.stubEnv("PORTAL_URL", FAKE_PORTAL_URL);
  vi.stubEnv("PORTAL_SYSTEM_NAME", FAKE_SYSTEM);
  vi.stubEnv("PORTAL_SYSTEM_SECRET", FAKE_SECRET);
  vi.stubEnv("HRMS_DEV_BYPASS", "");
});
afterEach(async () => { if (!db.closed) await db.close(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("which dates take a day off the schedule", () => {
  it("is every date except a Special working holiday", () => {
    expect(isDayOff({ type: "Holiday", kind: "Regular" })).toBe(true);
    expect(isDayOff({ type: "Holiday", kind: "Special non-working" })).toBe(true);
    expect(isDayOff({ type: "Holiday", kind: "Special working" })).toBe(false);
    expect(isDayOff({ type: "Closure", kind: null })).toBe(true);
    expect(isDayOff({ type: "Other", kind: null })).toBe(true);
    expect(daysOff([
      { date: "2026-11-30", type: "Holiday", kind: "Regular" }, { date: "2026-11-14", type: "Holiday", kind: "Special working" },
      { date: "2026-11-21", type: "Holiday", kind: "Special non-working" }, { date: "2026-11-07", type: "Closure", kind: null }, { date: "2026-11-08", type: "Other", kind: null },
    ])).toEqual(["2026-11-30", "2026-11-21", "2026-11-07", "2026-11-08"]);
  });
});

describe("scheduled days with a Special working holiday", () => {
  it("keeps a Special working Saturday as a scheduled day for a Mon-Sat Employee: 25 days, as with no holiday at all", async () => {
    const period = await performance().openPeriod(NOV);
    const ana = await employee("Ana Cruz", MON_SAT);
    expect(await scheduled(ana, period.id)).toHaveLength(25);

    await holiday("2026-11-14", "Special working Saturday", "Special working");

    const days = await scheduled(ana, period.id);
    expect(days).toHaveLength(25);
    expect(days).toContain("2026-11-14");
  });

  it("still takes off a Regular holiday (Monday 30 Nov: 24 days), a Special non-working one (Saturday 21 Nov: 23 days) and a Closure (Saturday 7 Nov: 22 days)", async () => {
    const period = await performance().openPeriod(NOV);
    const ana = await employee("Ana Cruz", MON_SAT);

    await holiday("2026-11-30", "Bonifacio Day", "Regular");
    expect(await scheduled(ana, period.id)).toHaveLength(24);
    await holiday("2026-11-21", "A special non-working Saturday", "Special non-working");
    expect(await scheduled(ana, period.id)).toHaveLength(23);
    await performance().addNonWorkingDate({ date: "2026-11-07", name: "Inventory", type: "Closure" });
    const days = await scheduled(ana, period.id);

    expect(days).toHaveLength(22);
    for (const off of ["2026-11-30", "2026-11-21", "2026-11-07"]) expect(days).not.toContain(off);
  });

  it("treats all four together by hand: 25 - 30 Nov - 21 Nov - 7 Nov = 22, with the Special working 14 Nov and 18 Nov kept", async () => {
    const period = await performance().openPeriod(NOV);
    const ana = await employee("Ana Cruz", MON_SAT);
    const ben = await employee("Ben Reyes", MON_FRI);
    await holiday("2026-11-14", "Special working Saturday", "Special working");
    await holiday("2026-11-18", "Special working Wednesday", "Special working");
    await holiday("2026-11-30", "Bonifacio Day", "Regular");
    await holiday("2026-11-21", "A special non-working Saturday", "Special non-working");
    await performance().addNonWorkingDate({ date: "2026-11-07", name: "Inventory", type: "Closure" });

    const anaDays = await scheduled(ana, period.id);
    expect(anaDays).toHaveLength(22);
    expect(anaDays).toEqual(expect.arrayContaining(["2026-11-14", "2026-11-18"]));
    // Mon-Fri: 21 weekdays, minus Monday 30 Nov; the Saturdays do not matter, and Wednesday 18 Nov stays.
    const benDays = await scheduled(ben, period.id);
    expect(benDays).toHaveLength(20);
    expect(benDays).toContain("2026-11-18");
    expect(benDays).not.toContain("2026-11-30");
  });

  it("changes when HR changes a date's kind: a Regular holiday made Special working is scheduled again, and the other way round", async () => {
    const period = await performance().openPeriod(NOV);
    const ben = await employee("Ben Reyes", MON_FRI);
    const entry = await holiday("2026-11-18", "A midweek day", "Regular");
    expect(await scheduled(ben, period.id)).toHaveLength(20);

    await performance().updateNonWorkingDate(entry.id, { date: "2026-11-18", name: "A midweek day", type: "Holiday", kind: "Special working" });
    expect(await scheduled(ben, period.id)).toHaveLength(21);

    await performance().updateNonWorkingDate(entry.id, { date: "2026-11-18", name: "A midweek day", type: "Holiday", kind: "Special non-working" });
    expect(await scheduled(ben, period.id)).toHaveLength(20);
  });

  it("does not change the scoring rules, because the formula is unchanged", () => {
    expect(SCORING_RULES_VERSION).toBe("2026-12");
  });
});

describe("the attendance preview agrees with the schedule", () => {
  it("expects attendance up to Monday 30 Nov when that day is Special working, and only to Friday 27 Nov when it is a Regular holiday", async () => {
    const period = await performance().openPeriod(NOV);
    await employee("Ana Cruz", MON_FRI);
    const rows = (last: string) => Array.from({ length: 30 }, (_, i) => `2026-11-${String(i + 1).padStart(2, "0")}`).filter((d) => d <= last)
      .map((date) => ({ employeeNumber: "2026-001", date, timeIn: "08:00", timeOut: "17:00" }));
    const entry = await holiday("2026-11-30", "Special working Monday", "Special working");

    expect((await performance().previewAttendance({ periodId: period.id, rows: rows("2026-11-27") })).coverage).toMatchObject({ covers: false, endsEarly: true, expectedTo: "2026-11-30" });
    await performance().updateNonWorkingDate(entry.id, { date: "2026-11-30", name: "Bonifacio Day", type: "Holiday", kind: "Regular" });
    expect((await performance().previewAttendance({ periodId: period.id, rows: rows("2026-11-27") })).coverage).toMatchObject({ covers: true, expectedTo: "2026-11-27" });
  });
});
