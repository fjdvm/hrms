import { formatClockTime, isClockTime } from "./validators/time";
import { WEEKDAYS, isWorkingDays } from "./validators/weekdays";
import type { EmployeeStatus } from "./employee-fields";

/**
 * The Employment section of an Employee's detail, built from the stored row. Pure functions, no database: `employees.read` loads the row and
 * hands it here. The probation date is passed through untouched, so the card and the edit form (which starts from the same field) always agree.
 */

export type EmploymentRow = {
  position: string; department: string | null; branch: string; startDate: string; status: EmployeeStatus;
  probationEndDate: string | null; reportsTo: string; schedule: string;
  shiftStart: string | null; shiftEnd: string | null; workingDays: number[] | null;
  /** Null for an Employee created by import: there is no Offer or Application behind them. */
  offerId: number | null; applicationId: number | null;
  /** The number the biometric scanner knows this Employee by; null until HR saves one. */
  biometricId?: string | null;
  /** When the Employee was created by import (they have no Portal account until HR links one); null otherwise. */
  importedAt?: string | null;
  /** How many times the start date was changed while Onboarding; the Start date history opens only when there are some. */
  startDateChanges?: number;
};

/** "Mon–Sat" for a run of three or more days in a row, otherwise the days listed ("Mon, Tue", "Mon–Wed, Fri"), in week order. */
export function compactWorkingDays(days: readonly number[]): string {
  const sorted = [...new Set(days)].sort((a, b) => a - b);
  const short = (day: number) => WEEKDAYS.find((d) => d.day === day)?.short ?? "";
  const parts: string[] = [];
  for (let i = 0; i < sorted.length; ) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j += 1;
    if (j - i >= 2) parts.push(`${short(sorted[i])}–${short(sorted[j])}`);
    else for (let k = i; k <= j; k += 1) parts.push(short(sorted[k]));
    i = j + 1;
  }
  return parts.join(", ");
}

/**
 * What the card shows as Work schedule: the working days and the shift hours ("Mon–Sat · 6:00 AM – 2:00 PM") when the whole shift is set, and
 * the stored schedule text alone otherwise. A shift is whole only when start, end and days are all set and valid; a partly filled one counts as none.
 */
export function workScheduleOf(row: Pick<EmploymentRow, "schedule" | "shiftStart" | "shiftEnd" | "workingDays">): string {
  const { shiftStart, shiftEnd, workingDays } = row;
  if (!isClockTime(shiftStart) || !isClockTime(shiftEnd) || !isWorkingDays(workingDays)) return row.schedule;
  return `${compactWorkingDays(workingDays)} · ${formatClockTime(shiftStart)} – ${formatClockTime(shiftEnd)}`;
}

/** The `employment` object of the detail read. `schedule` stays the stored text (the edit form edits it); `workSchedule` is what the card shows. */
export function employmentOf(row: EmploymentRow) {
  return {
    position: row.position, department: row.department, branch: row.branch, startDate: row.startDate, status: row.status,
    biometricId: row.biometricId ?? null, probationEndDate: row.probationEndDate, startDateChanges: row.startDateChanges ?? 0, reportsTo: row.reportsTo, schedule: row.schedule, workSchedule: workScheduleOf(row),
    shiftStart: row.shiftStart, shiftEnd: row.shiftEnd, workingDays: row.workingDays,
    hiredFrom: row.offerId === null || row.applicationId === null ? null : { offerId: row.offerId, applicationId: row.applicationId, offerUrl: `/offers/${row.offerId}`, applicationUrl: `/applicants/${row.applicationId}` },
    imported: row.importedAt != null,
  };
}
