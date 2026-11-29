/**
 * What the evaluation-period and company-calendar modules share: the error they throw, the problem codes it carries, and the small checks
 * on ids, dates and database error codes. Kept apart so `company-calendar.ts` and `performance-periods.ts` do not import each other.
 */

export type PeriodProblem =
  | "type-invalid" | "year-invalid" | "dates-invalid" | "end-before-start" | "range-too-long" | "grace-invalid" | "overlap"
  | "date-invalid" | "name-empty" | "name-too-long" | "name-characters" | "calendar-type-invalid" | "notes-invalid" | "date-taken"
  | "holiday-kind-required" | "holiday-kind-invalid" | "holiday-kind-not-allowed"
  | "unknown-period" | "unknown-employee" | "day-outside-period" | "unknown-entry";

export class PeriodError extends Error {
  /** `overlaps` names the period an overlapping one runs into; `existing` names the calendar entry that already has the date. */
  constructor(public readonly problem: PeriodProblem, public readonly extra: { overlaps?: { id: number; name: string }; existing?: string } = {}) {
    super(`Period: ${problem}`);
  }
}

export const YEAR_MIN = 2000;
export const YEAR_MAX = 2100;

export const validYear = (year: unknown): year is number => Number.isInteger(year) && (year as number) >= YEAR_MIN && (year as number) <= YEAR_MAX;
export const validId = (id: unknown): id is number => Number.isInteger(id) && (id as number) >= 1 && (id as number) <= 2147483647;
export const inYears = (date: string) => Number(date.slice(0, 4)) >= YEAR_MIN && Number(date.slice(0, 4)) <= YEAR_MAX;
export const isCode = (error: unknown, code: string) => Boolean(error && typeof error === "object" && "code" in error && error.code === code);
