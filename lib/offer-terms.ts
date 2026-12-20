// Offer terms and their rules. No database or server imports, so the Draft form (a client component) can use it.
import { shiftError } from "./shift-rule";
import { scheduleProblems, type WorkSchedule } from "./work-schedule";

export const OFFER_STATUSES = ["Draft", "Sent", "Accepted", "Declined"] as const;
export type OfferStatus = (typeof OFFER_STATUSES)[number];
/** What the list shows: an Offer on a Withdrawn Application reads as Withdrawn, whatever it was; one HR ended for missing documents reads as Forfeited. */
export type OfferDisplayStatus = OfferStatus | "Withdrawn" | "Forfeited";
export type OfferTab = "All" | OfferDisplayStatus;
export const OFFER_TABS: OfferTab[] = ["All", "Draft", "Sent", "Accepted", "Declined", "Forfeited", "Withdrawn"];

export const EMPLOYMENT_TYPES = ["Full-time", "Part-time", "Contractual"] as const;
export const PROBATION_PERIODS = ["None", "3 months", "6 months"] as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];
export type ProbationPeriod = (typeof PROBATION_PERIODS)[number];

/** The terms Staff fill in. Dates are calendar dates, "YYYY-MM-DD". The Work schedule is saved structured, and its summary text is written to the Offer's `schedule`. */
export type OfferTerms = {
  monthlySalary: number;
  startDate: string;
  employmentType: EmploymentType;
  workSchedule: WorkSchedule;
  probation: ProbationPeriod;
  reportsTo: string;
};

/** A real calendar date written "YYYY-MM-DD". */
export const isValidDate = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);

const manilaToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });

/** Where a problem shows: each term, and the Work schedule's three inputs (days, start, end) on their own. */
export type TermField = Exclude<keyof OfferTerms, "workSchedule"> | "workDays" | "shiftStart" | "shiftEnd";

/** Whether the terms may be saved; the Draft form and the module both use it. */
export function termsProblems(terms: unknown, today = manilaToday()): Partial<Record<TermField, string>> {
  const input = (terms && typeof terms === "object" ? terms : {}) as Record<string, unknown>;
  const problems: Partial<Record<TermField, string>> = {};
  const { monthlySalary, startDate, employmentType, workSchedule, probation, reportsTo } = input;
  if (!Number.isSafeInteger(monthlySalary) || (monthlySalary as number) <= 0 || (monthlySalary as number) > 2_147_483_647) problems.monthlySalary = "Enter the monthly salary in whole pesos.";
  if (typeof startDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !new Date(`${startDate}T00:00:00Z`).toISOString().startsWith(startDate)) problems.startDate = "Choose a start date.";
  if (!EMPLOYMENT_TYPES.includes(employmentType as EmploymentType)) problems.employmentType = "Choose an employment type.";
  const schedule = scheduleProblems(workSchedule);
  if (schedule.days) problems.workDays = schedule.days;
  if (schedule.start) problems.shiftStart = schedule.start;
  if (schedule.end) problems.shiftEnd = schedule.end;
  else if (!schedule.start) {
    const { start, end } = workSchedule as { start: string; end: string };
    const shift = shiftError(start, end);
    if (shift) problems.shiftEnd = shift;
  }
  if (!PROBATION_PERIODS.includes(probation as ProbationPeriod)) problems.probation = "Choose a probation period.";
  if (typeof reportsTo !== "string" || reportsTo.trim() === "") problems.reportsTo = "Choose who they report to.";
  return problems;
}
