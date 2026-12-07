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

/** The steps to start by themselves: none when ineligible or when this version was already seen, otherwise each step of this version whose Modules they hold, in order. */
export function stepsToStart({ eligible, seenVersions, permittedPages = [] }: StartInput, steps: readonly TourStep[] = TOUR_STEPS, version = TOUR_VERSION): TourStep[] {
  if (!eligible || seenVersions.includes(version)) return [];
  return stepsForReplay(permittedPages, steps, version);
}

/** Replay always gives the full tour for the Modules held now, whatever was seen before. */
export function stepsForReplay(permittedPages: readonly string[], steps: readonly TourStep[] = TOUR_STEPS, version = TOUR_VERSION): TourStep[] {
  const held = heldModules(permittedPages);
  return steps.filter((step) => step.since <= version && needed(step, held));
}
