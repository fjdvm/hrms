import { MODULES, type ModuleName } from "@/lib/modules";
import { TOUR_STEPS, TOUR_VERSION, type TourStep } from "./steps";

/**
 * Who gets the tour and which steps. An account the Portal marks eligible, and has not yet seen this version, gets the full tour; an account
 * not marked, or marked false, or with no mark at all, gets nothing, and nothing is read or written for it.
 */
export const isTourEligible = (mark: unknown): boolean => mark === true;

export type StartInput = { eligible: boolean; seenVersions: readonly number[]; permittedPages?: readonly string[] };

/** The Modules a Staff member holds, by the same pages the sidebar is built from, so the tour never points at a tab they cannot open. */
export const heldModules = (permittedPages: readonly string[]): ModuleName[] => MODULES.filter((m) => permittedPages.includes(m.href)).map((m) => m.name);

const needed = (step: TourStep, held: readonly ModuleName[]) => !step.modules || step.modules.some((name) => held.includes(name));

export type TourPlan = { mode: "full" | "whats-new" | "none"; steps: TourStep[] };
const NOTHING: TourPlan = { mode: "none", steps: [] };

/**
 * What starts by itself, by the versions this Staff member has seen. Never seen any: the full tour. Seen only earlier versions: just the steps added
 * after the latest one they saw, once, as What's new, and nothing at all when none of those is for a Module they hold. Seen this version: nothing.
 * Ineligible: nothing, whatever was seen.
 */
export function startPlan({ eligible, seenVersions, permittedPages = [] }: StartInput, steps: readonly TourStep[] = TOUR_STEPS, version = TOUR_VERSION): TourPlan {
  if (!eligible || seenVersions.includes(version)) return NOTHING;
  const earlier = seenVersions.filter((seen) => seen < version);
  if (earlier.length === 0) {
    const full = stepsForReplay(permittedPages, steps, version);
    return full.length === 0 ? NOTHING : { mode: "full", steps: full };
  }
  const latest = Math.max(...earlier);
  const added = stepsForReplay(permittedPages, steps, version).filter((step) => step.since > latest);
  return added.length === 0 ? NOTHING : { mode: "whats-new", steps: added };
}

/** The steps to start by themselves (see startPlan). */
export const stepsToStart = (input: StartInput, steps: readonly TourStep[] = TOUR_STEPS, version = TOUR_VERSION): TourStep[] => startPlan(input, steps, version).steps;

/** Replay always gives the full tour for the Modules held now, whatever was seen before. */
export function stepsForReplay(permittedPages: readonly string[], steps: readonly TourStep[] = TOUR_STEPS, version = TOUR_VERSION): TourStep[] {
  const held = heldModules(permittedPages);
  return steps.filter((step) => step.since <= version && needed(step, held));
}
