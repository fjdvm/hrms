import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { performanceFor } from "@/lib/performance";
import { FAKE_PORTAL_URL, FAKE_SECRET, FAKE_SYSTEM, FakePortal, portalFetch } from "./fake-portal";

const staff = { id: "u-ada", name: "Ada Okafor", username: "ada", email: "ada@example.test", role: "HR Officer" };
let db: PGlite;
let portal: FakePortal;
let handle: string | undefined;
// The server action reads the session from the request's cookie; here the Performance interface is built from the session the test chose.
vi.mock("@/lib/portal/performance", () => ({ performanceForRequest: async () => performanceFor(handle, db, () => new Date("2026-11-16T02:00:00Z")) }));
const { nonWorkingDayFor } = await import("@/app/(hrms)/training/date-actions");

beforeEach(async () => {
  db = new PGlite();
  await db.exec(await readFile(new URL("./fixtures/careers-job-postings.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("./fixtures/careers-applications.sql", import.meta.url), "utf8"));
  await db.exec(`CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text NOT NULL, email text NOT NULL UNIQUE)`);
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter((name) => name.endsWith(".sql")).sort()) await db.exec(await readFile(new URL(name, directory), "utf8"));
  await db.exec(`CREATE SCHEMA neon_auth; CREATE TABLE neon_auth."user" (id text PRIMARY KEY);`);
  portal = new FakePortal();
  vi.stubGlobal("fetch", portalFetch(portal));
  vi.stubEnv("PORTAL_URL", FAKE_PORTAL_URL);
  vi.stubEnv("PORTAL_SYSTEM_NAME", FAKE_SYSTEM);
  vi.stubEnv("PORTAL_SYSTEM_SECRET", FAKE_SECRET);
  vi.stubEnv("HRMS_DEV_BYPASS", "");
  const performer = performanceFor(portal.signIn(staff, ["Performance"]), db);
  await performer.addNonWorkingDate({ date: "2026-11-30", name: "Bonifacio Day", type: "Holiday", kind: "Regular", notes: "Secret note" });
  await performer.addNonWorkingDate({ date: "2026-02-25", name: "EDSA Revolution Anniversary", type: "Holiday", kind: "Special working" });
  handle = portal.signIn({ ...staff, id: "u-tess", username: "tess" }, ["Training"]);
});
afterEach(async () => { if (!db.closed) await db.close(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("the single-date lookup for the Training form", () => {
  it("gives a holder of Training, who does not hold Performance, the calendar's entry on a date: its date, name, type and kind only", async () => {
    const result = await nonWorkingDayFor("2026-11-30");

    expect(result).toEqual({ ok: true, day: { date: "2026-11-30", name: "Bonifacio Day", type: "Holiday", kind: "Regular" } });
    expect(JSON.stringify(result)).not.toContain("Secret note");
  });

  it("gives the kind of a Special working day, so the form can show no note, and no entry for a normal day", async () => {
    expect(await nonWorkingDayFor("2026-02-25")).toMatchObject({ ok: true, day: { kind: "Special working" } });
    expect(await nonWorkingDayFor("2026-12-02")).toEqual({ ok: true, day: null });
  });

  it("is not ok, rather than an error, for someone who holds neither Module, a session the Portal does not know, a Portal outage and a date that is not real", async () => {
    handle = portal.signIn({ ...staff, id: "u-hiring", username: "hiring" }, ["Hiring"]);
    expect(await nonWorkingDayFor("2026-11-30")).toEqual({ ok: false });
    handle = undefined;
    expect(await nonWorkingDayFor("2026-11-30")).toEqual({ ok: false });
    handle = portal.signIn({ ...staff, id: "u-tess", username: "tess" }, ["Training"]);
    expect(await nonWorkingDayFor("2026-02-30")).toEqual({ ok: false });
    expect(await nonWorkingDayFor("")).toEqual({ ok: false });
    portal.unavailable = true;
    expect(await nonWorkingDayFor("2026-11-30")).toEqual({ ok: false });
  });

  it("changes nothing: it only reads", async () => {
    const counts = async () => (await db.query<{ calendar: number; audit: number }>(`SELECT (SELECT count(*) FROM hrms_company_calendar)::int AS calendar, (SELECT count(*) FROM hrms_performance_audit)::int AS audit`)).rows[0];
    const before = await counts();
    await nonWorkingDayFor("2026-11-30");
    expect(await counts()).toEqual(before);
  });
});
