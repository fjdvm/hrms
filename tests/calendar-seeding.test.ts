import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PeriodError, performanceFor } from "@/lib/performance";
import { seedCalendarYear } from "@/lib/calendar-seeding";
import { HOLIDAY_LIBRARY, holidaysForYear } from "@/lib/ph-holidays";
import { manilaYear, seedCalendar } from "../scripts/seed-calendar.mjs";
import { FAKE_PORTAL_URL, FAKE_SECRET, FAKE_SYSTEM, FakePortal, portalFetch } from "./fake-portal";

const staff = { id: "u-ada", name: "Ada Okafor", username: "ada", email: "ada@example.test", role: "HR Officer" };
let db: PGlite;
let portal: FakePortal;
let handle: string;
const performance = (session: string | undefined = handle) => performanceFor(session, db, () => new Date("2026-11-29T02:00:00Z"));

beforeEach(async () => {
  db = new PGlite();
  await db.exec(await readFile(new URL("./fixtures/careers-job-postings.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("./fixtures/careers-applications.sql", import.meta.url), "utf8"));
  await db.exec(`CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text NOT NULL, email text NOT NULL UNIQUE)`);
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter((name) => name.endsWith(".sql")).sort()) await db.exec(await readFile(new URL(name, directory), "utf8"));
  await db.exec(`CREATE SCHEMA neon_auth; CREATE TABLE neon_auth."user" (id text PRIMARY KEY);`);
  portal = new FakePortal();
  handle = portal.signIn(staff, ["Performance"]);
  vi.stubGlobal("fetch", portalFetch(portal));
  vi.stubEnv("PORTAL_URL", FAKE_PORTAL_URL);
  vi.stubEnv("PORTAL_SYSTEM_NAME", FAKE_SYSTEM);
  vi.stubEnv("PORTAL_SYSTEM_SECRET", FAKE_SECRET);
  vi.stubEnv("HRMS_DEV_BYPASS", "");
});
afterEach(async () => { if (!db.closed) await db.close(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const audit = async () => (await db.query<{ actor_id: string; actor_name: string; action: string; subject_id: string; detail: unknown }>(
  `SELECT actor_id, actor_name, action, subject_id, detail FROM hrms_performance_audit WHERE action = 'calendar-seeded' ORDER BY id`)).rows;
const rows = async () => (await db.query<{ date: string; name: string; type: string; kind: string | null; source: string; estimated: boolean; notes: string | null }>(
  `SELECT date::text AS date, name, type, holiday_kind AS kind, source, estimated, notes FROM hrms_company_calendar ORDER BY date`)).rows;

describe("filling a year of the Company calendar", () => {
  it("writes the year's Philippine holidays as system rows with their kind, and records the year as seeded", async () => {
    const result = await performance().fillCalendarYear(2026);

    expect(result).toEqual({ year: 2026, added: 21, skipped: 0, alreadySeeded: false });
    const entries = await rows();
    expect(entries.map((entry) => [entry.date, entry.name, entry.kind])).toEqual(holidaysForYear(2026).holidays.map((holiday) => [holiday.date, holiday.name, holiday.kind]));
    expect(entries.every((entry) => entry.type === "Holiday" && entry.source === "system")).toBe(true);
    expect(entries.find((entry) => entry.date === "2026-12-25")).toMatchObject({ name: "Christmas Day", kind: "Regular" });
    expect(entries.find((entry) => entry.date === "2026-11-01")).toMatchObject({ name: "All Saints' Day", kind: "Special non-working" });
    expect(entries.find((entry) => entry.date === "2026-02-25")).toMatchObject({ kind: "Special working" });
    expect((await db.query(`SELECT year, library_name, library_version, seeded_by_name FROM hrms_calendar_seeded_years`)).rows)
      .toEqual([{ year: 2026, library_name: "date-holidays", library_version: HOLIDAY_LIBRARY.version, seeded_by_name: "Ada Okafor" }]);
  });

  it("marks the Eid dates as estimates and no other date", async () => {
    await performance().fillCalendarYear(2026);

    const estimated = (await rows()).filter((entry) => entry.estimated).map((entry) => entry.name);
    expect(estimated).toEqual(["Eid'l Fitr", "Eid'l Adha"]);
    expect((await performance().listNonWorkingDates()).filter((entry) => entry.estimated).every((entry) => entry.source === "system")).toBe(true);
  });

  it("changes nothing when it runs again", async () => {
    await performance().fillCalendarYear(2026);
    const before = await rows();

    const again = await performance().fillCalendarYear(2026);

    expect(again).toEqual({ year: 2026, added: 0, skipped: 0, alreadySeeded: true });
    expect(await rows()).toEqual(before);
    expect(await audit()).toHaveLength(1);
    expect((await db.query(`SELECT count(*)::int AS n FROM hrms_calendar_seeded_years`)).rows).toEqual([{ n: 1 }]);
  });

  it("never brings back a date HR removed", async () => {
    await performance().fillCalendarYear(2026);
    const christmasEve = (await performance().listNonWorkingDates()).find((entry) => entry.date === "2026-12-24")!;
    await performance().removeNonWorkingDate(christmasEve.id);

    await performance().fillCalendarYear(2026);

    const dates = (await rows()).map((entry) => entry.date);
    expect(dates).not.toContain("2026-12-24");
    expect(dates).toHaveLength(20);
  });

  it("leaves a date HR edited as HR left it, and a seeded Eid estimate stays cleared", async () => {
    await performance().fillCalendarYear(2026);
    const eid = (await performance().listNonWorkingDates()).find((entry) => entry.name === "Eid'l Fitr")!;
    await performance().updateNonWorkingDate(eid.id, { date: "2026-03-21", name: "Eid'l Fitr (announced)", type: "Holiday", kind: "Regular", notes: "Proclaimed" });

    await performance().fillCalendarYear(2026);

    const entries = await rows();
    expect(entries.find((entry) => entry.date === "2026-03-21")).toMatchObject({ name: "Eid'l Fitr (announced)", estimated: false, notes: "Proclaimed", source: "system" });
    expect(entries.some((entry) => entry.date === "2026-03-20")).toBe(false);
  });

  it("lets a date HR added by hand win over the seeded one", async () => {
    await performance().addNonWorkingDate({ date: "2026-06-12", name: "Independence Day (company)", type: "Closure", notes: "Office closed" });

    const result = await performance().fillCalendarYear(2026);

    expect(result).toMatchObject({ added: 20, skipped: 1 });
    expect((await rows()).find((entry) => entry.date === "2026-06-12")).toMatchObject({ name: "Independence Day (company)", type: "Closure", kind: null, source: "manual", notes: "Office closed" });
    expect(await audit()).toEqual([expect.objectContaining({ detail: expect.objectContaining({ added: 20 }) })]);
  });

  it("keeps the winner of a shared date and the other names in its notes", async () => {
    await performance().fillCalendarYear(2020);

    const shared = (await rows()).find((entry) => entry.date === "2020-04-09")!;
    expect(shared.name).toBe("Araw ng Kagitingan");
    expect(shared.notes).toContain("Also: Maundy Thursday");
    expect(holidaysForYear(2020).holidays.find((holiday) => holiday.date === "2020-04-09")?.notes).toBe(shared.notes);
  });

  it("writes an audit entry with the year, the dates added and the library's name and version", async () => {
    await performance().fillCalendarYear(2027);

    expect(await audit()).toEqual([{
      actor_id: "u-ada", actor_name: "Ada Okafor", action: "calendar-seeded", subject_id: "2027",
      detail: { year: 2027, added: 21, library: { name: "date-holidays", version: HOLIDAY_LIBRARY.version } },
    }]);
  });

  it("fills each year on its own", async () => {
    await performance().fillCalendarYear(2026);
    await performance().fillCalendarYear(2027);

    expect((await rows()).map((entry) => entry.date.slice(0, 4))).toEqual([...Array(21).fill("2026"), ...Array(21).fill("2027")]);
    expect((await db.query(`SELECT year FROM hrms_calendar_seeded_years ORDER BY year`)).rows).toEqual([{ year: 2026 }, { year: 2027 }]);
  });

  it("refuses a year outside 2000 to 2100, and a Staff member without the Performance Module", async () => {
    for (const year of [1999, 2101, 2026.5, Number.NaN, "2026" as never]) {
      await expect(performance().fillCalendarYear(year)).rejects.toMatchObject({ problem: "year-invalid" });
      await expect(performance().fillCalendarYear(year)).rejects.toBeInstanceOf(PeriodError);
    }
    const denied = performance(portal.signIn({ ...staff, id: "u-bo", username: "bo" }, ["Training"]));
    await expect(denied.fillCalendarYear(2026)).rejects.toMatchObject({ reason: "denied" });
    expect(await rows()).toEqual([]);
  });
});

describe("filling from any list", () => {
  it("writes the list it is given, with the estimate flag and notes, and refuses a date outside the year", async () => {
    const library = { name: "test-list", version: "1.0.0" };
    const actor = { id: "system", name: "HRMS" };
    const holidays = [{ date: "2026-03-20", name: "Eid'l Fitr", kind: "Regular", estimated: true }, { date: "2026-06-12", name: "Independence Day", kind: "Regular", notes: "Also: X (Regular)" }] as const;

    expect(await seedCalendarYear(db, { year: 2026, holidays, library, actor })).toEqual({ year: 2026, added: 2, skipped: 0, alreadySeeded: false });

    expect(await rows()).toEqual([
      { date: "2026-03-20", name: "Eid'l Fitr", type: "Holiday", kind: "Regular", source: "system", estimated: true, notes: null },
      { date: "2026-06-12", name: "Independence Day", type: "Holiday", kind: "Regular", source: "system", estimated: false, notes: "Also: X (Regular)" },
    ]);
    await expect(seedCalendarYear(db, { year: 2027, holidays, library, actor })).rejects.toThrow("outside 2027");
    await expect(seedCalendarYear(db, { year: 1999, holidays: [], library, actor })).rejects.toThrow("1999");
    expect((await db.query(`SELECT year FROM hrms_calendar_seeded_years`)).rows).toEqual([{ year: 2026 }]);
  });
});

describe("the seeding statement on its own", () => {
  it("does nothing for a year that is already claimed, even when a date was removed since, and when two requests race", async () => {
    const library = { name: "test-list", version: "1.0.0" };
    const actor = { id: "system", name: "HRMS" };
    const holidays = [{ date: "2026-06-12", name: "Independence Day", kind: "Regular" }, { date: "2026-12-25", name: "Christmas Day", kind: "Regular" }] as const;
    await seedCalendarYear(db, { year: 2026, holidays, library, actor });
    await db.query(`DELETE FROM hrms_company_calendar WHERE date = '2026-12-25'`);

    const again = await seedCalendarYear(db, { year: 2026, holidays, library, actor });

    expect(again).toEqual({ year: 2026, added: 0, skipped: 0, alreadySeeded: true });
    expect((await rows()).map((entry) => entry.date)).toEqual(["2026-06-12"]);
    const race = await Promise.all([2027, 2027].map((year) => seedCalendarYear(db, { year, holidays: [{ date: "2027-01-01", name: "New Year's Day", kind: "Regular" }], library, actor })));
    expect(race.filter((result) => !result.alreadySeeded)).toHaveLength(1);
    expect((await audit()).map((entry) => entry.subject_id)).toEqual(["2026", "2027"]);
  });
});

describe("the seeding script", () => {
  it("fills the current and the next year in Manila time, once", async () => {
    expect(manilaYear(new Date("2026-12-31T17:00:00Z"))).toBe(2027);
    expect(manilaYear(new Date("2026-12-31T15:59:00Z"))).toBe(2026);

    const first = await seedCalendar(db, new Date("2026-11-29T02:00:00Z"));
    const second = await seedCalendar(db, new Date("2026-11-29T02:00:00Z"));

    expect(first.map(({ year, added }) => [year, added])).toEqual([[2026, 21], [2027, 21]]);
    expect(second.every((result) => result.alreadySeeded && result.added === 0)).toBe(true);
    expect(await audit()).toEqual([
      expect.objectContaining({ actor_id: "system", actor_name: "HRMS", subject_id: "2026" }),
      expect.objectContaining({ actor_id: "system", actor_name: "HRMS", subject_id: "2027" }),
    ]);
  });
});
