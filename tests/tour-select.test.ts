import { expect, it } from "vitest";
import { isTourEligible, stepsToStart } from "@/lib/tour/select";
import { TOUR_STEPS, TOUR_VERSION } from "@/lib/tour/steps";

it("only an account the Portal marked eligible with a real true counts; false, missing or anything else does not", () => {
  expect(isTourEligible(true)).toBe(true);
  for (const mark of [false, undefined, null, "true", 1, {}, []]) expect(isTourEligible(mark), String(mark)).toBe(false);
});

it("an eligible account that has not seen this version starts the whole tour, in order", () => {
  const steps = stepsToStart({ eligible: true, seenVersions: [] });
  expect(steps.map((step) => step.id)).toEqual(["welcome", "notifications", "closing"]);
  expect(steps).toEqual([...TOUR_STEPS]);
});

it("an ineligible account gets nothing, whatever it has or has not seen", () => {
  expect(stepsToStart({ eligible: false, seenVersions: [] })).toEqual([]);
  expect(stepsToStart({ eligible: false, seenVersions: [TOUR_VERSION] })).toEqual([]);
});

it("an account that already finished or skipped this version never starts it by itself again", () => {
  expect(stepsToStart({ eligible: true, seenVersions: [TOUR_VERSION] })).toEqual([]);
  expect(stepsToStart({ eligible: true, seenVersions: [0, TOUR_VERSION] })).toEqual([]);
});

it("the first slice's steps hold no names or figures and each outlines a real part of the shell", () => {
  expect(new Set(TOUR_STEPS.map((step) => step.id)).size).toBe(TOUR_STEPS.length);
  for (const step of TOUR_STEPS) {
    expect(step.since).toBeLessThanOrEqual(TOUR_VERSION);
    expect(step.title + step.text).not.toMatch(/\d/);
    expect(step.text.split(/(?<=\.)\s/)).toHaveLength(2);
  }
  expect(TOUR_STEPS.map((step) => step.target)).toEqual(["sidebar", "bell", "profile"]);
});
