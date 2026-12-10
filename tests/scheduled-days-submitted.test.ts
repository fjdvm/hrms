import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { performanceFor, type RawAttendanceRow } from "@/lib/performance";
import { FAKE_PORTAL_URL, FAKE_SECRET, FAKE_SYSTEM, FakePortal, portalFetch } from "./fake-portal";
import { cashierPosition } from "./cashier-fixture";

/**
 * A Special working day is a scheduled day. A submitted evaluation keeps the scheduled days it was submitted with, so a later change to the
 * calendar does not touch it; a draft recomputes them from the live calendar. November 2026 has 21 weekdays; 18 Nov is a Wednesday.
 */
const staff = { id: "u-ada", name: "Ada Okafor", username: "ada", email: "ada@example.test", role: "HR Officer" };
const NOV = { type: "Month", year: 2026, month: 11 } as const;
const WEDNESDAY = "2026-11-18";
let db: PGlite;
let handle: string;
const performance = () => performanceFor(handle, db, () => new Date("2026-12-01T02:00:00Z"));

const WEEKDAYS = Array.from({ length: 30 }, (_, i) => `2026-11-${String(i + 1).padStart(2, "0")}`).filter((d) => {
  const day = new Date(`${d}T00:00:00Z`).getUTCDay();
  return day >= 1 && day <= 5;
});

/** A Mon-Fri Employee with a full on-time month, both Trainings completed and a rating of 80, ready to submit. */
async function ready() {
  const period = await performance().openPeriod(NOV);
  const offer = (await db.query<{ id: number }>(`INSERT INTO public.hrms_offers (application_id, status, monthly_salary, start_date, employment_type, schedule, probation, reports_to, branch, created_by_name)
    VALUES (1, 'Accepted', 19000, '2026-01-05', 'Full-time', 'Mon-Fri', 'None', 'Paolo', 'Cainta branch', 'Ada') RETURNING id`)).rows[0].id;
  const id = (await db.query<{ id: number }>(`INSERT INTO public.hrms_employees (employee_number, offer_id, application_id, full_name, email, position, department, branch, start_date, monthly_salary, employment_type, schedule, probation, reports_to, status, hired_by_name)
    VALUES ('2026-001', $1, 1, 'Ana Cruz', 'ana@example.test', 'Branch Cashier', 'Retail', 'Cainta branch', '2026-01-05', 19000, 'Full-time', 'Mon-Fri', 'None', 'Paolo', 'Regular', 'Ada') RETURNING id`, [offer])).rows[0].id;
  await db.query(`UPDATE public.hrms_employees SET shift_start = '08:00', shift_end = '17:00', working_days = ARRAY[1,2,3,4,5]::smallint[] WHERE id = $1`, [id]);
  const rows: RawAttendanceRow[] = WEEKDAYS.map((date) => ({ employeeNumber: "2026-001", date, timeIn: "08:00", timeOut: "17:00" }));
  await performance().importAttendance({ fileName: "nov.csv", rows });
  for (const [index, status] of ["Completed", "Completed"].entries()) {
    const training = (await db.query<{ id: number }>(`INSERT INTO public.hrms_trainings (title, trainer, training_date, start_time, end_time, mode, location, created_by_name)
      VALUES ('Session', 'QA', $1, '09:00', '11:00', 'In person', 'Kitchen', 'Ada') RETURNING id`, [`2026-11-0${index + 2}`])).rows[0].id;
    await db.query(`INSERT INTO public.hrms_training_assignments (training_id, employee_id, status) VALUES ($1, $2, $3)`, [training, id, status]);
  }
  await performance().saveRating(id, period.id, { rating: 80, comments: "Reliable and punctual." });
  return { period, id };
}
const specialWorking = (kind: string) => ({ date: WEDNESDAY, name: "A midweek day", type: "Holiday", kind });

beforeEach(async () => {
  db = new PGlite();
  await db.exec(await readFile(new URL("./fixtures/careers-job-postings.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("./fixtures/careers-applications.sql", import.meta.url), "utf8"));
  await db.exec(`CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text NOT NULL, email text NOT NULL UNIQUE)`);
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter((name) => name.endsWith(".sql")).sort()) await db.exec(await readFile(new URL(name, directory), "utf8"));
  // Performance evaluates Cashiers only: make the test Employees' position one.
  await cashierPosition(db);
  await db.exec(`CREATE SCHEMA neon_auth; CREATE TABLE neon_auth."user" (id text PRIMARY KEY);`);
  const portal = new FakePortal();
  handle = portal.signIn(staff, ["Performance"]);
  vi.stubGlobal("fetch", portalFetch(portal));
  vi.stubEnv("PORTAL_URL", FAKE_PORTAL_URL);
  vi.stubEnv("PORTAL_SYSTEM_NAME", FAKE_SYSTEM);
  vi.stubEnv("PORTAL_SYSTEM_SECRET", FAKE_SECRET);
  vi.stubEnv("HRMS_DEV_BYPASS", "");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(async () => { if (!db.closed) await db.close(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("a Special working day and the evaluations", () => {
  it("keeps the scheduled days a submitted evaluation was submitted with when the day is later made a day off", async () => {
    const { period, id } = await ready();
    const entry = await performance().addNonWorkingDate(specialWorking("Special working"));
    await performance().submitEvaluation(id, period.id);
    const baseline = await performance().evaluationFor(id, period.id);
    expect(baseline.scheduledDays).toHaveLength(21);
    expect(baseline.scheduledDays).toContain(WEDNESDAY);

    await performance().updateNonWorkingDate(entry.id, specialWorking("Regular"));

    const after = await performance().evaluationFor(id, period.id);
    expect(after.scheduledDays).toEqual(baseline.scheduledDays);
    expect(after.score).toEqual(baseline.score);
    expect(await performance().scheduleFor(id, period.id)).toMatchObject({ scorable: true, scheduledDays: expect.not.arrayContaining([WEDNESDAY]) });
  });

  it("lets a draft follow the live calendar: a Special working day is scheduled, and stops being when it is made a day off", async () => {
    const { period, id } = await ready();
    const entry = await performance().addNonWorkingDate(specialWorking("Special working"));
    expect((await performance().evaluationFor(id, period.id)).scheduledDays).toHaveLength(21);

    await performance().updateNonWorkingDate(entry.id, specialWorking("Regular"));

    const draft = await performance().evaluationFor(id, period.id);
    expect(draft.scheduledDays).toHaveLength(20);
    expect(draft.scheduledDays).not.toContain(WEDNESDAY);
  });

  it("lets an evaluation in review recompute too: the Wednesday leaves the schedule when it becomes a Regular holiday", async () => {
    const { period, id } = await ready();
    const entry = await performance().addNonWorkingDate(specialWorking("Special working"));
    const status = async () => (await performance().roster(period.id)).rows[0].status;
    expect(await status()).not.toBe("Evaluated");

    await performance().updateNonWorkingDate(entry.id, specialWorking("Special non-working"));

    expect(await status()).not.toBe("Evaluated");
    expect((await performance().evaluationFor(id, period.id)).scheduledDays).not.toContain(WEDNESDAY);
  });
});
