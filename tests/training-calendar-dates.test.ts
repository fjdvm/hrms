import { readFileSync, readdirSync, statSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PerformanceError, PeriodError, performanceFor } from "@/lib/performance";
import { trainingCalendarDayEvents, trainingCalendarRange } from "@/lib/training-calendar";
import { FAKE_PORTAL_URL, FAKE_SECRET, FAKE_SYSTEM, FakePortal, portalFetch } from "./fake-portal";

const staff = { id: "u-ada", name: "Ada Okafor", username: "ada", email: "ada@example.test", role: "HR Officer" };
let db: PGlite;
let portal: FakePortal;
let performerHandle: string;
const as = (modules: string[], id = "u-x") => performanceFor(portal.signIn({ ...staff, id, username: id }, modules), db, () => new Date("2026-11-16T02:00:00Z"));
const training = () => as(["Training"], "u-tess");
const performance = () => performanceFor(performerHandle, db, () => new Date("2026-11-16T02:00:00Z"));

beforeEach(async () => {
  db = new PGlite();
  await db.exec(await readFile(new URL("./fixtures/careers-job-postings.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("./fixtures/careers-applications.sql", import.meta.url), "utf8"));
  await db.exec(`CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text NOT NULL, email text NOT NULL UNIQUE)`);
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter((name) => name.endsWith(".sql")).sort()) await db.exec(await readFile(new URL(name, directory), "utf8"));
  await db.exec(`CREATE SCHEMA neon_auth; CREATE TABLE neon_auth."user" (id text PRIMARY KEY);`);
  portal = new FakePortal();
  performerHandle = portal.signIn(staff, ["Performance"]);
  vi.stubGlobal("fetch", portalFetch(portal));
  vi.stubEnv("PORTAL_URL", FAKE_PORTAL_URL);
  vi.stubEnv("PORTAL_SYSTEM_NAME", FAKE_SYSTEM);
  vi.stubEnv("PORTAL_SYSTEM_SECRET", FAKE_SECRET);
  vi.stubEnv("HRMS_DEV_BYPASS", "");
  await performance().addNonWorkingDate({ date: "2026-11-30", name: "Bonifacio Day", type: "Holiday", kind: "Regular", notes: "Secret note HR typed" });
  await performance().addNonWorkingDate({ date: "2026-11-14", name: "Special working Saturday", type: "Holiday", kind: "Special working" });
  await performance().addNonWorkingDate({ date: "2026-11-07", name: "Inventory", type: "Closure", notes: "Stock count" });
  await performance().addNonWorkingDate({ date: "2026-12-24", name: "Company outing", type: "Other" });
});
afterEach(async () => { if (!db.closed) await db.close(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const problem = async (promise: Promise<unknown>) => {
  const error = await promise.then(() => undefined, (e: unknown) => e);
  expect(error).toBeInstanceOf(PeriodError);
  return (error as PeriodError).problem;
};

describe("the calendar's dates for Training", () => {
  it("lets a holder of the Training Module, who does not hold Performance, read a range, in date order", async () => {
    expect(await training().nonWorkingDatesFor({ from: "2026-11-01", to: "2026-11-30" })).toEqual([
      { date: "2026-11-07", name: "Inventory", type: "Closure", kind: null },
      { date: "2026-11-14", name: "Special working Saturday", type: "Holiday", kind: "Special working" },
      { date: "2026-11-30", name: "Bonifacio Day", type: "Holiday", kind: "Regular" },
    ]);
  });

  it("is what the Training calendar draws for a holder of Training who does not hold Performance: a shaded day and a chip for each day off, none for a Special working day", async () => {
    const range = trainingCalendarRange({ mode: "week", date: "2026-11-14" }); // Mon 9 Nov to Mon 16 Nov, exclusive; the Special working Saturday is the 14th
    const events = trainingCalendarDayEvents(await training().nonWorkingDatesFor(range), "week");

    expect(events.map((event) => [event.start, event.title, event.classNames[0]])).toEqual([["2026-11-14", "Special working Saturday · Special working day", "hrms-day-working"]]);
    const month = trainingCalendarDayEvents(await training().nonWorkingDatesFor(trainingCalendarRange({ mode: "month", date: "2026-11-14" })), "month");
    expect(month.filter((event) => event.display === "background").map((event) => event.start)).toEqual(["2026-11-07", "2026-11-30"]);
    expect(month.filter((event) => event.extendedProps.chip).map((event) => event.title)).toEqual(
      ["Inventory · Closure", "Special working Saturday · Special working day", "Bonifacio Day · Holiday"]);
  });

  it("reads a single date, and nothing for a date that is not on the calendar", async () => {
    expect(await training().nonWorkingDatesFor({ date: "2026-11-30" })).toEqual([{ date: "2026-11-30", name: "Bonifacio Day", type: "Holiday", kind: "Regular" }]);
    expect(await training().nonWorkingDatesFor({ date: "2026-11-29" })).toEqual([]);
    expect(await training().nonWorkingDatesFor({ from: "2027-03-01", to: "2027-03-31" })).toEqual([]);
  });

  it("returns only the date, the name, the type and the kind: never who added it, the notes, the source, the estimate or any audit data", async () => {
    const [entry] = await training().nonWorkingDatesFor({ date: "2026-11-30" });

    expect(Object.keys(entry).sort()).toEqual(["date", "kind", "name", "type"]);
    expect(JSON.stringify(await training().nonWorkingDatesFor({ from: "2026-01-01", to: "2026-12-31" }))).not.toMatch(/Secret note|Stock count|Ada Okafor|addedBy|source|estimated|notes/);
  });

  it("returns a Special working day with its kind, so a screen can tell it from a day off, and a Closure and Other with none", async () => {
    const dates = await training().nonWorkingDatesFor({ from: "2026-11-01", to: "2026-12-31" });

    expect(dates.find((d) => d.date === "2026-11-14")?.kind).toBe("Special working");
    expect(dates.find((d) => d.date === "2026-11-07")?.kind).toBeNull();
    expect(dates.find((d) => d.date === "2026-12-24")?.kind).toBeNull();
    expect(dates.filter((d) => d.kind !== "Special working").map((d) => d.date)).toEqual(["2026-11-07", "2026-11-30", "2026-12-24"]);
  });

  it("is open to a holder of the Performance Module too, and to one who holds both", async () => {
    expect(await performance().nonWorkingDatesFor({ date: "2026-11-30" })).toHaveLength(1);
    expect(await as(["Training", "Performance"], "u-both").nonWorkingDatesFor({ date: "2026-11-30" })).toHaveLength(1);
  });

  it("refuses someone who holds neither Module, and a session the Portal does not know", async () => {
    await expect(as(["Hiring"], "u-hiring").nonWorkingDatesFor({ date: "2026-11-30" })).rejects.toMatchObject({ reason: "denied" });
    await expect(as([], "u-none").nonWorkingDatesFor({ from: "2026-11-01", to: "2026-11-30" })).rejects.toBeInstanceOf(PerformanceError);
    await expect(performanceFor(undefined, db).nonWorkingDatesFor({ date: "2026-11-30" })).rejects.toMatchObject({ reason: "invalid" });
  });

  it("says unavailable, never denied, when the Portal cannot answer", async () => {
    const handle = portal.signIn({ ...staff, id: "u-tess", username: "tess" }, ["Training"]);
    portal.unavailable = true;
    await expect(performanceFor(handle, db).nonWorkingDatesFor({ date: "2026-11-30" })).rejects.toMatchObject({ reason: "unavailable" });
  });

  it("does not let Training change the calendar: the other calendar functions still need Performance", async () => {
    await expect(training().addNonWorkingDate({ date: "2026-12-25", name: "Christmas Day", type: "Holiday", kind: "Regular" })).rejects.toMatchObject({ reason: "denied" });
    await expect(training().listNonWorkingDates()).rejects.toMatchObject({ reason: "denied" });
    await expect(training().removeNonWorkingDate(1)).rejects.toMatchObject({ reason: "denied" });
  });

  it("is read-only: reading writes no row and no audit entry", async () => {
    const counts = async () => (await db.query<{ calendar: number; audit: number; outbox: number }>(
      `SELECT (SELECT count(*) FROM hrms_company_calendar)::int AS calendar, (SELECT count(*) FROM hrms_performance_audit)::int AS audit, (SELECT count(*) FROM hrms_audit_outbox)::int AS outbox`)).rows[0];
    const before = await counts();

    await training().nonWorkingDatesFor({ from: "2026-01-01", to: "2026-12-31" });
    await training().nonWorkingDatesFor({ date: "2026-11-30" });

    expect(await counts()).toEqual(before);
  });

  it("refuses a bad date, an upside-down or over-long range, and anything that is not a date", async () => {
    for (const input of [{ date: "2026-02-30" }, { date: "" }, { date: "1999-12-31" }, { from: "2026-12-01", to: "2026-11-01" }, { from: "2026-01-01", to: "2027-01-02" }, { from: "2026-01-01" }, {}, { date: 20261130 }] as never[]) {
      expect(await problem(training().nonWorkingDatesFor(input))).toBe("dates-invalid");
    }
    expect(await training().nonWorkingDatesFor({ from: "2026-01-01", to: "2026-12-31" })).toHaveLength(4);
  });
});

describe("Training code does not read the calendar table", () => {
  const root = join(__dirname, "..");
  const sources = (directory: string): string[] => readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    if (name === "node_modules" || name.startsWith(".")) return [];
    return statSync(path).isDirectory() ? sources(path) : /\.(ts|tsx)$/.test(name) ? [path] : [];
  });

  it("is read only inside the calendar module and the seeding statement", () => {
    const readers = ["lib", "app", "components"].flatMap((directory) => sources(join(root, directory)))
      .filter((file) => readFileSync(file, "utf8").includes("hrms_company_calendar")).map((file) => relative(root, file)).sort();
    expect(readers).toEqual(["lib/calendar-seeding.ts", "lib/company-calendar.ts"]);
  });
});
