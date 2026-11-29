"use server";

import type { TrainingDate } from "@/lib/company-calendar";
import { PerformanceError, PeriodError } from "@/lib/performance";
import { performanceForRequest } from "@/lib/portal/performance";

/** The Company calendar's entry on a date, or none: what the Training form needs to warn that the date is a non-working date. Never blocks a save. */
export type NonWorkingDayResult = { ok: true; day: TrainingDate | null } | { ok: false };

/**
 * One date from the Company calendar, through the single-date read of the Performance interface (#544), which a holder of Training can use without Performance.
 * Called when the date changes, on a user action. A date that is not real, or a Portal that cannot answer, is `ok: false` and the form shows no note; any other failure is a bug and is thrown.
 */
export async function nonWorkingDayFor(date: string): Promise<NonWorkingDayResult> {
  try {
    const [day] = await (await performanceForRequest()).nonWorkingDatesFor({ date });
    return { ok: true, day: day ?? null };
  } catch (error) {
    if (error instanceof PerformanceError || error instanceof PeriodError) return { ok: false };
    throw error;
  }
}
