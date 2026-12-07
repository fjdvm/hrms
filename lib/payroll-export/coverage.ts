import { periodLabel } from "../attendance-format";

/** What the dialog and the file say about how much of the period the imported attendance covers. */
export type Coverage = {
  /** The last date any import covers inside the period, or null when none does. */
  coveredThrough: string | null;
  /** Days of the period after `coveredThrough` on which at least one Employee is scheduled: they have no data yet. */
  noDataDays: number;
  /** Employees in the period with no attendance at all (and no confirmation): they are listed at the end of the file. */
  employeesWithNoAttendance: number;
};

/** The days in `[after, to]` (exclusive of `after`) that someone is scheduled to work, from the sorted union of every Employee's scheduled days. */
export function daysWithoutData(scheduled: readonly string[], coveredThrough: string | null): number {
  const days = new Set(scheduled);
  return [...days].filter((day) => coveredThrough === null || day > coveredThrough).length;
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/**
 * The warning the dialog shows when the attendance does not cover the whole period or someone has none; null when it does and nobody lacks it.
 * It never says "absent" for a day without data.
 */
export function coverageWarning(period: { start: string; end: string }, coverage: Coverage): string | null {
  if (coverage.noDataDays === 0 && coverage.employeesWithNoAttendance === 0) return null;
  const parts: string[] = [];
  if (coverage.coveredThrough === null) parts.push(`No attendance has been imported for ${periodLabel(period.start, period.end)}. Every day shows as no data, not as absences.`);
  else if (coverage.noDataDays > 0) parts.push(`Attendance covers ${periodLabel(period.start, coverage.coveredThrough)}. ${plural(coverage.noDataDays, "day has", "days have")} no import yet and show as no data, not as absences.`);
  if (coverage.employeesWithNoAttendance > 0 && coverage.coveredThrough !== null) {
    parts.push(`${plural(coverage.employeesWithNoAttendance, "Employee has", "Employees have")} no attendance in the period and ${coverage.employeesWithNoAttendance === 1 ? "is" : "are"} listed at the end of the file.`);
  }
  return parts.join(" ");
}
