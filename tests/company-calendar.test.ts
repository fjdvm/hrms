import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PeriodError, performanceFor } from "@/lib/performance";
import { FAKE_PORTAL_URL, FAKE_SECRET, FAKE_SYSTEM, FakePortal, portalFetch } from "./fake-portal";

const MIGRATION = "0058-company-calendar-kind.sql";
const staff = { id: "u-ada", name: "Ada Okafor", username: "ada", email: "ada@example.test", role: "HR Officer" };
let db: PGlite;
let handle: string;
const performance = () => performanceFor(handle, db, () => new Date("2026-11-16T02:00:00Z"));
const directory = new URL("../migrations/", import.meta.url);
const migrations = async () => (await readdir(directory)).filter((name) => name.endsWith(".sql")).sort();
const run = async (names: string[]) => { for (const name of names) await db.exec(await readFile(new URL(name, directory), "utf8")); };

/** The database with the migrations before the calendar-kind one, so existing rows can be written the old way. */
async function freshDatabase(through: "before" | "all") {
  db = new PGlite();
  await db.exec(await readFile(new URL("./fixtures/careers-job-postings.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("./fixtures/careers-applications.sql", import.meta.url), "utf8"));
  await db.exec(`CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text NOT NULL, email text NOT NULL UNIQUE)`);
  const all = await migrations();
  await run(through === "all" ? all : all.filter((name) => name < MIGRATION));
  await db.exec(`CREATE SCHEMA neon_auth; CREATE TABLE neon_auth."user" (id text PRIMARY KEY);`);
  const portal = new FakePortal();
  handle = portal.signIn(staff, ["Performance"]);
  vi.stubGlobal("fetch", portalFetch(portal));
  vi.stubEnv("PORTAL_URL", FAKE_PORTAL_URL);
  vi.stubEnv("PORTAL_SYSTEM_NAME", FAKE_SYSTEM);
  vi.stubEnv("PORTAL_SYSTEM_SECRET", FAKE_SECRET);
  vi.stubEnv("HRMS_DEV_BYPASS", "");
}
afterEach(async () => { if (!db.closed) await db.close(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const problem = async (promise: Promise<unknown>) => {
  const error = await promise.then(() => undefined, (e: unknown) => e);
  expect(error).toBeInstanceOf(PeriodError);
  return (error as PeriodError).problem;
};
const audit = async () => (await db.query<{ action: string; detail: unknown }>(`SELECT action, detail FROM hrms_performance_audit ORDER BY id`)).rows;
const seeded = (date: string, name: string, kind: string, estimated = false) => db.query(
  `INSERT INTO hrms_company_calendar (date, name, type, holiday_kind, source, estimated, created_by_id, created_by_name) VALUES ($1, $2, 'Holiday', $3, 'system', $4, 'system', 'HRMS')`, [date, name, kind, estimated]);

describe("the migration on a calendar that already has rows", () => {
  beforeEach(async () => {
    await freshDatabase("before");
    await db.exec(`INSERT INTO hrms_company_calendar (date, name, type, created_by_id, created_by_name) VALUES
      ('2026-11-30', 'Bonifacio Day', 'Holiday', 'a', 'Ada'), ('2026-11-02', 'Inventory closure', 'Closure', 'a', 'Ada'), ('2026-12-24', 'Outing', 'Other', 'a', 'Ada')`);
    await run([MIGRATION]);
  });

  it("makes the existing Holidays Regular, manual and not estimated, and gives a Closure and Other no kind", async () => {
    const { rows } = await db.query(`SELECT name, holiday_kind AS kind, source, estimated FROM hrms_company_calendar ORDER BY date`);
    expect(rows).toEqual([
      { name: "Inventory closure", kind: null, source: "manual", estimated: false },
      { name: "Bonifacio Day", kind: "Regular", source: "manual", estimated: false },
      { name: "Outing", kind: null, source: "manual", estimated: false },
    ]);
  });

  it("lists the backfilled rows through the Performance interface with their kind", async () => {
    const entries = await performance().listNonWorkingDates();
    expect(entries.find((entry) => entry.name === "Bonifacio Day")).toMatchObject({ kind: "Regular", source: "manual", estimated: false });
    expect(entries.find((entry) => entry.name === "Outing")).toMatchObject({ kind: null });
  });
});

describe("the database rules", () => {
  beforeEach(() => freshDatabase("all"));

  it("needs a kind on a Holiday and refuses one on a Closure or Other, whatever the code does", async () => {
    const insert = (type: string, kind: string | null) => db.query(`INSERT INTO hrms_company_calendar (date, name, type, holiday_kind, created_by_id, created_by_name) VALUES ('2027-01-01', 'X', $1, $2, 'a', 'A')`, [type, kind]);
    await expect(insert("Holiday", null)).rejects.toThrow();
    await expect(insert("Closure", "Regular")).rejects.toThrow();
    await expect(insert("Other", "Special working")).rejects.toThrow();
    await expect(insert("Holiday", "Moveable")).rejects.toThrow();
    await expect(insert("Holiday", "Regular")).resolves.toBeDefined();
  });

  it("defaults to manual and not estimated, and only allows system or manual as a source", async () => {
    await db.query(`INSERT INTO hrms_company_calendar (date, name, type, created_by_id, created_by_name) VALUES ('2027-01-02', 'Outing', 'Other', 'a', 'A')`);
    expect((await db.query(`SELECT source, estimated FROM hrms_company_calendar`)).rows).toEqual([{ source: "manual", estimated: false }]);
    await expect(db.query(`UPDATE hrms_company_calendar SET source = 'imported'`)).rejects.toThrow();
  });

  it("remembers which years HRMS has filled, once each", async () => {
    const seed = (year: number) => db.query(`INSERT INTO hrms_calendar_seeded_years (year, library_name, library_version, seeded_by_id, seeded_by_name) VALUES ($1, 'date-holidays', '3.39.2', 'u-ada', 'Ada Okafor')`, [year]);
    await seed(2026);
    await expect(seed(2026)).rejects.toThrow();
    await expect(seed(1999)).rejects.toThrow();
    expect((await db.query(`SELECT year, library_name, library_version FROM hrms_calendar_seeded_years`)).rows).toEqual([{ year: 2026, library_name: "date-holidays", library_version: "3.39.2" }]);
  });
});

describe("adding and editing a date with a kind", () => {
  beforeEach(() => freshDatabase("all"));

  it("keeps the kind of a Holiday, and none for a Closure or Other", async () => {
    const holiday = await performance().addNonWorkingDate({ date: "2026-11-30", name: "Bonifacio Day", type: "Holiday", kind: "Regular" });
    const special = await performance().addNonWorkingDate({ date: "2026-11-01", name: "All Saints' Day", type: "Holiday", kind: "Special non-working" });
    const closure = await performance().addNonWorkingDate({ date: "2026-11-02", name: "Inventory closure", type: "Closure" });
    const other = await performance().addNonWorkingDate({ date: "2026-12-24", name: "Outing", type: "Other", kind: null });

    expect([holiday.kind, special.kind, closure.kind, other.kind]).toEqual(["Regular", "Special non-working", null, null]);
    expect(holiday).toMatchObject({ source: "manual", estimated: false });
  });

  it("refuses a Holiday without a kind or with an unknown one, and a kind on a Closure or Other", async () => {
    const ok = { date: "2026-12-25", name: "Christmas Day" };
    expect(await problem(performance().addNonWorkingDate({ ...ok, type: "Holiday" }))).toBe("holiday-kind-required");
    expect(await problem(performance().addNonWorkingDate({ ...ok, type: "Holiday", kind: "" }))).toBe("holiday-kind-invalid");
    expect(await problem(performance().addNonWorkingDate({ ...ok, type: "Holiday", kind: "Moveable" }))).toBe("holiday-kind-invalid");
    expect(await problem(performance().addNonWorkingDate({ ...ok, type: "Holiday", kind: 5 as never }))).toBe("holiday-kind-invalid");
    expect(await problem(performance().addNonWorkingDate({ ...ok, type: "Closure", kind: "Regular" }))).toBe("holiday-kind-not-allowed");
    expect(await problem(performance().addNonWorkingDate({ ...ok, type: "Other", kind: "Special working" }))).toBe("holiday-kind-not-allowed");
    expect(await performance().listNonWorkingDates()).toEqual([]);
  });

  it("validates the kind when editing too, and changing the type changes whether there is a kind", async () => {
    const entry = await performance().addNonWorkingDate({ date: "2026-11-30", name: "Bonifacio Day", type: "Holiday", kind: "Regular" });
    expect(await problem(performance().updateNonWorkingDate(entry.id, { date: "2026-11-30", name: "Bonifacio Day", type: "Holiday" }))).toBe("holiday-kind-required");
    expect(await problem(performance().updateNonWorkingDate(entry.id, { date: "2026-11-30", name: "Bonifacio Day", type: "Closure", kind: "Regular" }))).toBe("holiday-kind-not-allowed");

    const closed = await performance().updateNonWorkingDate(entry.id, { date: "2026-11-30", name: "Bonifacio Day", type: "Closure" });
    expect(closed.kind).toBeNull();
    const back = await performance().updateNonWorkingDate(entry.id, { date: "2026-11-30", name: "Bonifacio Day", type: "Holiday", kind: "Special working" });
    expect(back.kind).toBe("Special working");
  });

  it("does not let the add and edit functions set the estimate or the source", async () => {
    const sneaky = { date: "2026-03-20", name: "Eid'l Fitr", type: "Holiday", kind: "Regular", estimated: true, source: "system" } as never;
    const added = await performance().addNonWorkingDate(sneaky);
    expect(added).toMatchObject({ estimated: false, source: "manual" });

    await seeded("2026-05-27", "Eid'l Adha", "Regular", true);
    const [, adha] = await performance().listNonWorkingDates();
    const edited = await performance().updateNonWorkingDate(adha.id, { date: "2026-05-27", name: "Eid'l Adha", type: "Holiday", kind: "Regular", estimated: true, source: "manual" } as never);
    expect(edited).toMatchObject({ estimated: false, source: "system" });
  });
});

describe("estimated seeded dates", () => {
  beforeEach(() => freshDatabase("all"));

  it("shows a seeded estimate as estimated, and an edit by HR clears it, even when HR changes nothing else", async () => {
    await seeded("2026-03-20", "Eid'l Fitr", "Regular", true);
    const [before] = await performance().listNonWorkingDates();
    expect(before).toMatchObject({ estimated: true, source: "system", kind: "Regular" });

    const confirmed = await performance().updateNonWorkingDate(before.id, { date: "2026-03-20", name: "Eid'l Fitr", type: "Holiday", kind: "Regular" });

    expect(confirmed.estimated).toBe(false);
    expect((await performance().listNonWorkingDates())[0].estimated).toBe(false);
  });

  it("leaves a seeded date that is not an estimate as it is when edited", async () => {
    await seeded("2026-06-12", "Independence Day", "Regular");
    const [entry] = await performance().listNonWorkingDates();
    expect((await performance().updateNonWorkingDate(entry.id, { date: "2026-06-12", name: "Independence Day", type: "Holiday", kind: "Regular", notes: "Mon" })).source).toBe("system");
  });
});

describe("counting the calendar", () => {
  beforeEach(async () => {
    await freshDatabase("all");
    await performance().addNonWorkingDate({ date: "2026-11-30", name: "Bonifacio Day", type: "Holiday", kind: "Regular" });
    await performance().addNonWorkingDate({ date: "2026-12-25", name: "Christmas Day", type: "Holiday", kind: "Regular" });
    await performance().addNonWorkingDate({ date: "2026-11-02", name: "Inventory closure", type: "Closure" });
  });

  it("counts the dates by Holiday, Closure and Other, with zero for a type that has none", async () => {
    expect(await performance().countNonWorkingDates()).toEqual({ Holiday: 2, Closure: 1, Other: 0 });
  });

  it("counts only the dates in a range, and refuses a bad one like the list does", async () => {
    expect(await performance().countNonWorkingDates({ from: "2026-11-01", to: "2026-11-30" })).toEqual({ Holiday: 1, Closure: 1, Other: 0 });
    expect(await performance().countNonWorkingDates({ from: "2027-01-01", to: "2027-01-31" })).toEqual({ Holiday: 0, Closure: 0, Other: 0 });
    expect(await problem(performance().countNonWorkingDates({ from: "2026-12-01", to: "2026-11-01" }))).toBe("dates-invalid");
  });
});

describe("the audit entries", () => {
  beforeEach(() => freshDatabase("all"));

  it("record the kind when a date is added, updated and removed", async () => {
    const entry = await performance().addNonWorkingDate({ date: "2026-11-30", name: "Bonifacio Day", type: "Holiday", kind: "Regular" });
    await performance().updateNonWorkingDate(entry.id, { date: "2026-11-30", name: "Bonifacio Day", type: "Holiday", kind: "Special non-working" });
    await performance().removeNonWorkingDate(entry.id);

    expect(await audit()).toEqual([
      { action: "non-working-date-added", detail: { date: "2026-11-30", name: "Bonifacio Day", type: "Holiday", kind: "Regular" } },
      { action: "non-working-date-updated", detail: { before: { date: "2026-11-30", name: "Bonifacio Day", type: "Holiday", kind: "Regular", notes: null }, after: { date: "2026-11-30", name: "Bonifacio Day", type: "Holiday", kind: "Special non-working", notes: null } } },
      { action: "non-working-date-removed", detail: { date: "2026-11-30", name: "Bonifacio Day", type: "Holiday", kind: "Special non-working" } },
    ]);
  });
});
