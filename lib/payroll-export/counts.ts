import { minutesOf } from "../validators/time";
import { isoWeekday } from "../performance-calendar";
import type { AttendanceRow } from "../performance-scoring";

/**
 * The payroll counts for one Employee and one pay period, as a pure function: no database and no clock. It applies the same rules as the
 * scoring engine (`scoreEvaluation`): a counted day is a scheduled day that is not excused; present means a time-in and a time-out; late is
 * a time-in after the shift start plus the grace period (exactly at that time is on time); undertime is a time-out before the shift end.
 *
 * A counted day after the last imported date is "no data", never an absence. A counted day on or before it with no usable row, or with a
 * time-in and no time-out, is an absence (the scoring engine leaves both out of the present days too).
 */
export type PayrollInput = {
  rows: readonly AttendanceRow[];
  shift: { start: string; end: string };
  graceMinutes: number;
  /** Dates the Employee is scheduled to work in the period (holidays and closures already taken out). */
  scheduledDays: readonly string[];
  /** Dates HR marked Excused for this Employee and period: approved leave. */
  excusedDays: readonly string[];
  /** Days HR marked Absent: a time-in with no time-out that HR resolved as an absence. They count as absences, not as present. */
  absentDays?: readonly string[];
  /** The last date any import covers inside the period; days after it have no data. Null when nothing was imported in the period. */
  coveredThrough: string | null;
  /** HR confirmed this Employee had no attendance: the covered days then count as absences instead of "no data". */
  noAttendanceConfirmed?: boolean;
};

export type PayrollCounts = {
  present: number;
  absences: number;
  lates: number;
  lateMinutes: number;
  undertimeMinutes: number;
  approvedLeave: number;
  /** Counted days that no import covers yet. */
  noDataDays: number;
  /** Minutes worked after the shift end on present days, in hours to two decimals. */
  overtimeHours: number;
};

export function payrollCounts(input: PayrollInput): PayrollCounts {
  const start = minutesOf(input.shift.start);
  const end = minutesOf(input.shift.end);
  const lateAfter = start + input.graceMinutes;
  const byDate = new Map(input.rows.map((row) => [row.date, row]));
  const excused = new Set(input.excusedDays);
  const absent = new Set(input.absentDays ?? []);
  const counted = [...new Set(input.scheduledDays)].filter((day) => !excused.has(day)).sort();
  const none = input.rows.length === 0;
  const covered = (day: string) => input.coveredThrough !== null && day <= input.coveredThrough && (!none || input.noAttendanceConfirmed === true);

  let present = 0, absences = 0, lates = 0, lateMinutes = 0, undertimeMinutes = 0, noDataDays = 0, overtimeMinutes = 0;
  for (const day of counted) {
    const row = byDate.get(day);
    if (!row || row.timeOut === null || absent.has(day)) {
      if (row || covered(day)) absences += 1;
      else noDataDays += 1;
      continue;
    }
    present += 1;
    if (minutesOf(row.timeIn) > lateAfter) { lates += 1; lateMinutes += minutesOf(row.timeIn) - start; }
    if (minutesOf(row.timeOut) < end) undertimeMinutes += end - minutesOf(row.timeOut);
    else overtimeMinutes += minutesOf(row.timeOut) - end;
  }
  return {
    present, absences, lates, lateMinutes, undertimeMinutes, noDataDays,
    approvedLeave: [...new Set(input.scheduledDays)].filter((day) => excused.has(day)).length,
    overtimeHours: Math.round((overtimeMinutes / 60) * 100) / 100,
  };
}

/**
 * Holidays in the period: the company's days off that fall on a day the Employee works, from their start date. These are the days taken out
 * of their scheduled days, so they are neither present nor absent.
 */
export function holidayCount(input: { periodStart: string; periodEnd: string; employeeStart: string; workingDays: readonly number[]; nonWorkingDates: readonly string[] }): number {
  const from = input.employeeStart > input.periodStart ? input.employeeStart : input.periodStart;
  const working = new Set(input.workingDays);
  return [...new Set(input.nonWorkingDates)].filter((day) => day >= from && day <= input.periodEnd && working.has(isoWeekday(day))).length;
}
