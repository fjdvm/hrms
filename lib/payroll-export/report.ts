import type { Database } from "../database";
import { daysOff } from "../company-calendar";
import { isWorking } from "../employee-fields";
import { scheduledDays } from "../performance-calendar";
import { PeriodError, type Period, type periodsModule } from "../performance-periods";
import type { AttendanceRow } from "../performance-scoring";
import { holidayCount, payrollCounts, type PayrollCounts } from "./counts";
import { daysWithoutData, type Coverage } from "./coverage";

/** One Employee's line of the export. `counts` is null for an Employee the file marks as no data. */
export type PayrollLine = {
  employeeNumber: string;
  name: string;
  branch: string;
  counts: PayrollCounts | null;
  holidays: number;
  /** Why the Employee has no counts: "No attendance" or "No shift set". Null for an Employee with counts. */
  note: "No attendance" | "No shift set" | null;
};
export type PayrollReport = { period: Period; coverage: Coverage; lines: PayrollLine[] };

type EmployeeRow = { id: number; employeeNumber: string; name: string; branch: string; status: string; start: string; shiftStart: string | null; shiftEnd: string | null; workingDays: number[] | null };

const group = <T extends { employeeId: number }>(rows: T[]) => {
  const byEmployee = new Map<number, T[]>();
  for (const row of rows) byEmployee.set(row.employeeId, [...(byEmployee.get(row.employeeId) ?? []), row]);
  return byEmployee;
};

/**
 * Reads everything the counts need for one pay period (a company Evaluation period) and works them out Employee by Employee. Read-only. The
 * Employees are the Probationary and Regular ones whose start date is on or before the period's end; those with counts come first, in name
 * order, and those with no attendance or no shift are listed at the end.
 */
export async function payrollReport(db: Database, periods: ReturnType<typeof periodsModule>, periodId: number): Promise<PayrollReport> {
  const period = await periods.requirePeriod(periodId);
  if (period.kind !== "Company") throw new PeriodError("unknown-period");
  const { lines, coverage } = await payrollLines(db, periods, { id: period.id, start: period.start, end: period.end, graceMinutes: period.graceMinutes });
  return { period, lines, coverage };
}

/** The window the counts are worked out for: a company pay period (`id` set), or any date range such as the Dashboard's (`id` null). */
export type ReportWindow = { id: number | null; start: string; end: string; graceMinutes: number };

/**
 * The same counts for any date range. HR's Excused days, Absent days and no-attendance confirmations are entered per pay period, so a range uses those of every
 * company period that overlaps it, limited to the dates inside the range.
 */
export const payrollRangeReport = (db: Database, periods: ReturnType<typeof periodsModule>, window: Omit<ReportWindow, "id">) => payrollLines(db, periods, { ...window, id: null });

async function payrollLines(db: Database, periods: ReturnType<typeof periodsModule>, period: ReportWindow): Promise<{ lines: PayrollLine[]; coverage: Coverage }> {
  const range = [period.start, period.end];
  // A pay period's own days, or every company period overlapping the range. The statement names only the parameters it uses.
  const overlapping = `SELECT id FROM public.hrms_evaluation_periods WHERE kind = 'Company' AND start_date <= $2::date AND end_date >= $1::date`;
  const periodIds = period.id === null ? overlapping : `SELECT $3::int`;
  const keyed = period.id === null ? range : [...range, period.id];
  const confirmedIds = period.id === null ? overlapping : `SELECT $1::int`;
  const employees = (await db.query<EmployeeRow>(`
    SELECT id, employee_number AS "employeeNumber", full_name AS name, branch, status, start_date::text AS start,
      to_char(shift_start, 'HH24:MI') AS "shiftStart", to_char(shift_end, 'HH24:MI') AS "shiftEnd", working_days::int[] AS "workingDays"
    FROM public.hrms_employees WHERE start_date <= $1::date ORDER BY full_name, id`, [period.end])).rows.filter((employee) => isWorking(employee.status));
  const attendance = group((await db.query<AttendanceRow & { employeeId: number }>(`
    SELECT employee_id AS "employeeId", date::text AS date, to_char(time_in, 'HH24:MI') AS "timeIn", to_char(time_out, 'HH24:MI') AS "timeOut"
    FROM public.hrms_performance_attendance WHERE date BETWEEN $1::date AND $2::date`, range)).rows);
  const excused = group((await db.query<{ employeeId: number; date: string }>(`SELECT DISTINCT employee_id AS "employeeId", date::text AS date FROM public.hrms_excused_days WHERE date BETWEEN $1::date AND $2::date AND period_id IN (${periodIds})`, keyed)).rows);
  const absent = group((await db.query<{ employeeId: number; date: string }>(`SELECT DISTINCT employee_id AS "employeeId", date::text AS date FROM public.hrms_absent_days WHERE date BETWEEN $1::date AND $2::date AND period_id IN (${periodIds})`, keyed)).rows);
  const confirmed = new Set((await db.query<{ employeeId: number }>(`SELECT DISTINCT employee_id AS "employeeId" FROM public.hrms_attendance_confirmations WHERE period_id IN (${confirmedIds})`, period.id === null ? range : [period.id])).rows.map((row) => row.employeeId));
  const nonWorkingDates = daysOff(await periods.listNonWorkingDates({ from: period.start, to: period.end }));
  const coveredThrough = [...attendance.values()].flat().reduce<string | null>((latest, row) => (latest === null || row.date > latest ? row.date : latest), null);

  const scheduledOf = (employee: EmployeeRow) => employee.workingDays?.length
    ? scheduledDays({ periodStart: period.start, periodEnd: period.end, employeeStart: employee.start, workingDays: employee.workingDays, nonWorkingDates }) : null;
  const withData: PayrollLine[] = [];
  const withoutData: PayrollLine[] = [];
  const everyScheduled: string[] = [];
  for (const employee of employees) {
    const scheduled = scheduledOf(employee);
    const base = { employeeNumber: employee.employeeNumber, name: employee.name, branch: employee.branch };
    if (!scheduled || !employee.shiftStart || !employee.shiftEnd) { withoutData.push({ ...base, counts: null, holidays: 0, note: "No shift set" }); continue; }
    everyScheduled.push(...scheduled);
    const rows = attendance.get(employee.id) ?? [];
    const holidays = holidayCount({ periodStart: period.start, periodEnd: period.end, employeeStart: employee.start, workingDays: employee.workingDays!, nonWorkingDates });
    if (rows.length === 0 && !confirmed.has(employee.id)) { withoutData.push({ ...base, counts: null, holidays, note: "No attendance" }); continue; }
    withData.push({ ...base, holidays, note: null, counts: payrollCounts({
      rows, shift: { start: employee.shiftStart, end: employee.shiftEnd }, graceMinutes: period.graceMinutes, scheduledDays: scheduled,
      excusedDays: (excused.get(employee.id) ?? []).map((row) => row.date), absentDays: (absent.get(employee.id) ?? []).map((row) => row.date),
      coveredThrough, noAttendanceConfirmed: confirmed.has(employee.id),
    }) });
  }
  return {
    lines: [...withData, ...withoutData],
    coverage: { coveredThrough, noDataDays: daysWithoutData(everyScheduled, coveredThrough), employeesWithNoAttendance: withoutData.filter((line) => line.note === "No attendance").length },
  };
}
