import { expect, it } from "vitest";
import { MODULES } from "@/lib/modules";
import { heldModules, isTourEligible, stepsForReplay, stepsToStart } from "@/lib/tour/select";
import { replayLine } from "@/lib/tour/replay";
import { TOUR_STEPS, TOUR_VERSION } from "@/lib/tour/steps";

const ALL = MODULES.map((m) => m.href);

it("only an account the Portal marked eligible with a real true counts; false, missing or anything else does not", () => {
  expect(isTourEligible(true)).toBe(true);
  for (const mark of [false, undefined, null, "true", 1, {}, []]) expect(isTourEligible(mark), String(mark)).toBe(false);
});

it("an eligible account that has not seen this version starts the whole tour, in order", () => {
  const steps = stepsToStart({ eligible: true, seenVersions: [], permittedPages: ALL });
  expect(steps.map((step) => step.id)).toEqual(["welcome", "dashboard", "hiring", "employee", "training", "performance", "notifications", "closing"]);
  expect(steps).toEqual([...TOUR_STEPS]);
});

it("an ineligible account gets nothing, whatever it has or has not seen", () => {
  expect(stepsToStart({ eligible: false, seenVersions: [], permittedPages: ALL })).toEqual([]);
  expect(stepsToStart({ eligible: false, seenVersions: [TOUR_VERSION], permittedPages: ALL })).toEqual([]);
});

it("an account that already finished or skipped this version never starts it by itself again", () => {
  expect(stepsToStart({ eligible: true, seenVersions: [TOUR_VERSION], permittedPages: ALL })).toEqual([]);
  expect(stepsToStart({ eligible: true, seenVersions: [0, TOUR_VERSION], permittedPages: ALL })).toEqual([]);
});

it("the first slice's steps hold no names or figures and each outlines a real part of the shell", () => {
  expect(new Set(TOUR_STEPS.map((step) => step.id)).size).toBe(TOUR_STEPS.length);
  for (const step of TOUR_STEPS) {
    expect(step.since).toBeLessThanOrEqual(TOUR_VERSION);
    expect(step.title + step.text).not.toMatch(/\d/);
    expect(step.text.split(/(?<=\.)\s/).length).toBeGreaterThanOrEqual(2);
  }
  expect(TOUR_STEPS.map((step) => step.target)).toEqual(["sidebar", "dashboard", "hiring", "employee", "training", "performance", "bell", "profile"]);
});

const idsFor = (held: string[]) => stepsToStart({ eligible: true, seenVersions: [], permittedPages: MODULES.filter((m) => held.includes(m.name)).map((m) => m.href) }).map((step) => step.id);

it("holding Modules the sidebar shows gives exactly their steps, between the welcome and the bell, in the sidebar's order", () => {
  expect(idsFor(["Dashboard"])).toEqual(["welcome", "dashboard", "notifications", "closing"]);
  expect(idsFor(["Offers"])).toEqual(["welcome", "hiring", "notifications", "closing"]);
  expect(idsFor(["Employee Onboarding", "Training"])).toEqual(["welcome", "employee", "training", "notifications", "closing"]);
  expect(idsFor(["Performance", "Dashboard", "Interviews", "Job Postings"])).toEqual(["welcome", "dashboard", "hiring", "performance", "notifications", "closing"]);
  expect(heldModules(["/training", "/nope"])).toEqual(["Training"]);
});

it("every one of the 511 combinations of Modules gets only steps it holds, in order, with 3 steps at the fewest and 8 at the most", () => {
  const order = TOUR_STEPS.map((step) => step.id);
  for (let mask = 1; mask < 1 << MODULES.length; mask++) {
    const held = MODULES.filter((_, i) => mask & (1 << i)).map((m) => m.name);
    const steps = stepsToStart({ eligible: true, seenVersions: [], permittedPages: MODULES.filter((m) => held.includes(m.name)).map((m) => m.href) });
    const label = held.join(", ");
    expect(steps.map((s) => s.id), label).toEqual(order.filter((id) => steps.some((s) => s.id === id)));
    for (const step of steps) if (step.modules) expect(step.modules.some((m) => held.includes(m)), `${step.id} for ${label}`).toBe(true);
    for (const step of TOUR_STEPS) if (step.modules?.some((m) => held.includes(m))) expect(steps.map((s) => s.id), `${step.id} for ${label}`).toContain(step.id);
    expect(steps.length, label).toBeGreaterThanOrEqual(3);
    expect(steps.length, label).toBeLessThanOrEqual(8);
  }
  expect(idsFor(MODULES.map((m) => m.name))).toHaveLength(8);
});

it("a Staff member with no Module at all, or only unknown pages, gets nothing to point at but the three fixed steps", () => {
  expect(stepsToStart({ eligible: true, seenVersions: [], permittedPages: [] }).map((s) => s.id)).toEqual(["welcome", "notifications", "closing"]);
});

it("replay always gives the full tour for the Modules held now, and the menu line counts it", () => {
  const pages = MODULES.filter((m) => ["Dashboard", "Offers"].includes(m.name)).map((m) => m.href);
  const ids = stepsForReplay(pages).map((s) => s.id);
  expect(ids).toEqual(["welcome", "dashboard", "hiring", "notifications", "closing"]);
  expect(stepsForReplay(ALL)).toHaveLength(8);
  expect(replayLine(ids.length)).toBe("5 steps · about 1 minute");
  expect(replayLine(1)).toBe("1 step · about 1 minute");
});
