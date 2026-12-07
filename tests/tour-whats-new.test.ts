import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, expect, it } from "vitest";
import { MODULES } from "@/lib/modules";
import { startPlan, stepsToStart } from "@/lib/tour/select";
import { recordSeen, seenVersions } from "@/lib/tour/seen";
import type { TourStep } from "@/lib/tour/steps";

const step = (id: string, since: number, modules?: TourStep["modules"]): TourStep => ({ id, since, modules, target: "sidebar", placement: "right", title: id, text: "One. Two." });
// Version 1 shipped welcome and the Dashboard; version 2 added Training and a closing; version 3 added Performance.
const STEPS = [step("welcome", 1), step("dashboard", 1, ["Dashboard"]), step("training", 2, ["Training"]), step("performance", 3, ["Performance"]), step("closing", 2)];
const pagesFor = (...names: string[]) => MODULES.filter((m) => names.includes(m.name)).map((m) => m.href);
const ids = (steps: TourStep[]) => steps.map((s) => s.id);
const plan = (seen: number[], version: number, ...held: string[]) => startPlan({ eligible: true, seenVersions: seen, permittedPages: pagesFor(...held) }, STEPS, version);

it("rows only for earlier versions give only the steps added after the latest one seen, for the Modules held", () => {
  expect(plan([1], 2, "Dashboard", "Training")).toEqual({ mode: "whats-new", steps: [STEPS[2], STEPS[4]] });
  expect(plan([1], 3, "Dashboard", "Training", "Performance").steps.map((s) => s.id)).toEqual(["training", "performance", "closing"]);
  expect(ids(plan([1, 2], 3, "Dashboard", "Training", "Performance").steps)).toEqual(["performance"]); // the latest seen is 2, not 1
  expect(plan([2], 3, "Performance").mode).toBe("whats-new");
});

it("no rows gives the full tour for the Modules held", () => {
  const full = plan([], 3, "Dashboard", "Performance");
  expect(full.mode).toBe("full");
  expect(ids(full.steps)).toEqual(["welcome", "dashboard", "performance", "closing"]);
});

it("rows for the current version start nothing by themselves, whatever else was seen", () => {
  expect(plan([3], 3, "Dashboard", "Training", "Performance")).toEqual({ mode: "none", steps: [] });
  expect(plan([1, 3], 3, "Dashboard")).toEqual({ mode: "none", steps: [] });
});

it("a What's new tour with no steps for the Modules held does not start", () => {
  // Version 3 only added Performance (plus nothing fixed): a Staff member without Performance has nothing new.
  const steps = [step("welcome", 1), step("performance", 3, ["Performance"])];
  expect(startPlan({ eligible: true, seenVersions: [1], permittedPages: pagesFor("Dashboard") }, steps, 3)).toEqual({ mode: "none", steps: [] });
  expect(startPlan({ eligible: true, seenVersions: [1], permittedPages: pagesFor("Performance") }, steps, 3).mode).toBe("whats-new");
});

it("an ineligible account gets nothing in any case, and stepsToStart is the plan's steps", () => {
  for (const seen of [[], [1], [3]]) expect(startPlan({ eligible: false, seenVersions: seen, permittedPages: pagesFor("Dashboard") }, STEPS, 3)).toEqual({ mode: "none", steps: [] });
  const input = { eligible: true, seenVersions: [1], permittedPages: pagesFor("Training") };
  expect(stepsToStart(input, STEPS, 2)).toEqual(startPlan(input, STEPS, 2).steps);
});

let db: PGlite;
beforeEach(async () => {
  db = new PGlite();
  await db.exec(await readFile(new URL("../migrations/0071-tour-seen.sql", import.meta.url), "utf8"));
});
afterEach(async () => { await db.close(); });

it("with the seen state in the database: finish version 1, get What's new once at version 2, then nothing", async () => {
  const held = pagesFor("Dashboard", "Training");
  const planFor = async (id: string, version: number) => startPlan({ eligible: true, seenVersions: await seenVersions(db, id), permittedPages: held }, STEPS, version);
  expect((await planFor("ada", 1)).mode).toBe("full");
  await recordSeen(db, "ada", "skipped", 1);
  expect(await planFor("ada", 1)).toEqual({ mode: "none", steps: [] });
  const next = await planFor("ada", 2);
  expect(next.mode).toBe("whats-new");
  expect(ids(next.steps)).toEqual(["training", "closing"]);
  await recordSeen(db, "ada", "completed", 2); // Done or Skip on What's new records the current version
  expect(await planFor("ada", 2)).toEqual({ mode: "none", steps: [] });
  expect((await planFor("grace", 2)).mode).toBe("full"); // a Staff member who never saw it gets everything
});
