import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

let db: PGlite;
const mocks = vi.hoisted(() => ({ overview: vi.fn(), cookie: vi.fn() }));
vi.mock("@/lib/database", () => ({ database: { query: (sql: string, values?: unknown[]) => db.query(sql, values) } }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: mocks.cookie }) }));
vi.mock("@/lib/portal/access", () => ({ accessFor: () => ({ overview: mocks.overview }) }));

import { endTour } from "@/app/(hrms)/tour-actions";
import { TourGate } from "@/components/tour/tour-gate";
import { MODULES } from "@/lib/modules";
import { recordSeen, seenVersions } from "@/lib/tour/seen";

const pages = MODULES.map((m) => m.href);
const rows = async () => (await db.query<{ staff_id: string; version: number; outcome: string }>(`SELECT staff_id, version, outcome FROM hrms_tour_seen ORDER BY staff_id, version`)).rows;
const signedIn = (over: Record<string, unknown> = {}) => mocks.overview.mockResolvedValue({ decision: "allowed", staff: { id: "portal-1", username: "ada", name: "Ada", email: "a@b.c", role: "Admin" }, pages: ["/dashboard"], tourEligible: true, ...over });

beforeEach(async () => {
  db = new PGlite();
  await db.exec(await readFile(new URL("../migrations/0071-tour-seen.sql", import.meta.url), "utf8"));
  mocks.cookie.mockReturnValue({ value: "handle" });
});
afterEach(async () => { await db.close(); vi.clearAllMocks(); });

it("records the current version once per Staff member, however it ended, and a second record changes nothing", async () => {
  expect(await recordSeen(db, "a", "skipped")).toBe(true);
  expect(await recordSeen(db, "a", "completed")).toBe(false);
  expect(await recordSeen(db, "b", "completed")).toBe(true);
  expect(await rows()).toEqual([{ staff_id: "a", version: 1, outcome: "skipped" }, { staff_id: "b", version: 1, outcome: "completed" }]);
  expect(await seenVersions(db, "a")).toEqual([1]);
  expect(await seenVersions(db, "nobody")).toEqual([]);
});

it("keeps a row per version, so a later version is recorded on its own", async () => {
  await recordSeen(db, "a", "completed", 1);
  expect(await recordSeen(db, "a", "completed", 2)).toBe(true);
  expect(await seenVersions(db, "a")).toEqual([1, 2]);
});

it("refuses an outcome the table does not know and holds nothing but ids, a version and an outcome", async () => {
  await expect(db.query(`INSERT INTO hrms_tour_seen (staff_id, version, outcome) VALUES ('a', 1, 'dismissed')`)).rejects.toThrow();
  const columns = (await db.query<{ column_name: string }>(`SELECT column_name FROM information_schema.columns WHERE table_name = 'hrms_tour_seen' ORDER BY column_name`)).rows.map((r) => r.column_name);
  expect(columns).toEqual(["outcome", "seen_at", "staff_id", "version"]);
});

it("the gate starts the tour for a new Staff member and not for one who has seen it", async () => {
  const fresh = await TourGate({ staffId: "portal-1", permittedPages: pages });
  expect(fresh).not.toBeNull();
  expect((fresh as { props: { steps: { id: string }[] } }).props.steps.map((s) => s.id)).toEqual(["welcome", "dashboard", "hiring", "employee", "training", "performance", "notifications", "closing"]);
  await recordSeen(db, "portal-1", "skipped");
  expect(await TourGate({ staffId: "portal-1", permittedPages: pages })).toBeNull();
  expect(await TourGate({ staffId: "portal-2", permittedPages: pages })).not.toBeNull();
});

it("Done, Skip tour and Escape each record the current version once through the action, and a second sign-in does not start it", async () => {
  signedIn();
  expect(await endTour("completed")).toEqual({ ok: true });
  expect(await endTour("skipped")).toEqual({ ok: true }); // a second tab: still one row
  expect(await rows()).toEqual([{ staff_id: "portal-1", version: 1, outcome: "completed" }]);
  expect(await TourGate({ staffId: "portal-1", permittedPages: pages })).toBeNull();
  signedIn({ staff: { username: "grace", name: "Grace", email: "g@b.c", role: "Admin" } });
  expect(await endTour("skipped")).toEqual({ ok: true });
  expect((await rows()).map((r) => [r.staff_id, r.outcome])).toEqual([["grace", "skipped"], ["portal-1", "completed"]]);
});

it("an ineligible, unmarked, signed-out or refused account records nothing, and a made-up outcome is ignored", async () => {
  for (const answer of [{ tourEligible: false }, { tourEligible: undefined }, { decision: "invalid" }, { decision: "denied" }, { decision: "unavailable" }]) {
    signedIn(answer);
    expect(await endTour("skipped")).toEqual({ ok: false });
  }
  signedIn();
  expect(await endTour("dismissed" as never)).toEqual({ ok: false });
  expect(await rows()).toEqual([]);
});

it("a replay records the current version again with its new outcome and time; a first run never overwrites", async () => {
  signedIn();
  await endTour("completed");
  const [{ seen_at: first }] = (await db.query<{ seen_at: string }>(`SELECT seen_at FROM hrms_tour_seen`)).rows;
  expect(await endTour("skipped")).toEqual({ ok: true });
  expect((await rows())[0].outcome).toBe("completed"); // not a replay: the first row stands
  await new Promise((resolve) => setTimeout(resolve, 5));
  expect(await endTour("skipped", true)).toEqual({ ok: true });
  expect(await rows()).toEqual([{ staff_id: "portal-1", version: 1, outcome: "skipped" }]);
  const [{ seen_at: again }] = (await db.query<{ seen_at: string }>(`SELECT seen_at FROM hrms_tour_seen`)).rows;
  expect(new Date(again).getTime()).toBeGreaterThan(new Date(first).getTime());
});

it("an ineligible account cannot record a replay either", async () => {
  signedIn({ tourEligible: false });
  expect(await endTour("completed", true)).toEqual({ ok: false });
  expect(await rows()).toEqual([]);
});
