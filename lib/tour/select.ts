import { TOUR_STEPS, TOUR_VERSION, type TourStep } from "./steps";

/**
 * Who gets the tour and which steps. An account the Portal marks eligible, and has not yet seen this version, gets the full tour; an account
 * not marked, or marked false, or with no mark at all, gets nothing, and nothing is read or written for it.
 */
export const isTourEligible = (mark: unknown): boolean => mark === true;

export type StartInput = { eligible: boolean; seenVersions: readonly number[] };

/** The steps to start by themselves: none when ineligible or when this version was already seen, otherwise the whole list. */
export function stepsToStart({ eligible, seenVersions }: StartInput, steps: readonly TourStep[] = TOUR_STEPS, version = TOUR_VERSION): TourStep[] {
  if (!eligible || seenVersions.includes(version)) return [];
  return steps.filter((step) => step.since <= version);
}
