import type { Database } from "./database";
import { daySpan, isCalendarDate, monthRange, periodName, quarterRange, scheduledDays } from "./performance-calendar";
import type { Actor } from "./performance-kpis";
import { LISTED, performanceAudit } from "./performance-audit";
import { calendarModule, daysOff } from "./company-calendar";
import { PeriodError, inYears, isCode, validId, validYear } from "./performance-period-shared";

export { PeriodError, type PeriodProblem } from "./performance-period-shared";
export { CALENDAR_TYPES, HOLIDAY_KINDS, NAME_MAX_LENGTH, NOTES_MAX_LENGTH, readCalendarEntry, type CalendarCounts, type CalendarEntry, type CalendarInput, type CalendarSource, type CalendarType, type HolidayKind, type TrainingDate } from "./company-calendar";

/**
 * Evaluation periods, the company calendar of non-working dates, excused days, and an Employee's scheduled days. One of
 * the small domain modules behind the Performance interface; it takes the Staff member and the database from the seam,
 * so access is decided there. The date rules themselves are pure functions in `performance-calendar.ts`.
 *
 * A period is company-wide, of type Month, Quarter or Custom, with a grace period in whole minutes (10 by default). No
 * two periods overlap by date, and there is no open or closed state. The company calendar is one list for the whole
 * company, applied to every period a date falls in. An Employee with no shift has no scheduled days and is reported as
 * not scorable, never as zero.
 */

export type PeriodType = "Month" | "Quarter" | "Custom";
export type Period = { id: number; type: PeriodType; kind: "Company" | "Employee"; employeeId: number | null; start: string; end: string; graceMinutes: number; name: string; createdByName: string };

export type OpenPeriodInput =
  | { type: "Month"; year: number; month: number; graceMinutes?: number }
  | { type: "Quarter"; year: number; quarter: number; graceMinutes?: number }
  | { type: "Custom"; start: string; end: string; graceMinutes?: number };

export type Schedule =
  | { scorable: true; scheduledDays: string[]; excusedDays: string[] }
  | { scorable: false; reason: "no-shift" };

export const DEFAULT_GRACE_MINUTES = 10;
export const MAX_GRACE_MINUTES = 120;
/** A Custom range covers at most a year; it keeps a mistyped end date from scheduling decades of days. */
export const MAX_CUSTOM_DAYS = 366;
export const MAX_EXCUSED_DAYS_PER_REQUEST = 366;

type PeriodRow = { id: number; type: PeriodType; kind: "Company" | "Employee"; employeeId: number | null; start: string; end: string; graceMinutes: number; createdByName: string };
const PERIOD_COLUMNS = `id, type, kind, employee_id AS "employeeId", start_date::text AS start, end_date::text AS "end", grace_minutes AS "graceMinutes", created_by_name AS "createdByName"`;
const toPeriod = (row: PeriodRow): Period => ({ ...row, name: periodName(row) });

/** Reads and checks what a Month, Quarter or Custom period covers, from untrusted input. */
export function readPeriod(input: OpenPeriodInput): { type: PeriodType; start: string; end: string; graceMinutes: number } {
  const given = (input ?? {}) as Record<string, unknown>;
  const graceMinutes = given.graceMinutes === undefined ? DEFAULT_GRACE_MINUTES : given.graceMinutes;
  if (!Number.isInteger(graceMinutes) || (graceMinutes as number) < 0 || (graceMinutes as number) > MAX_GRACE_MINUTES) throw new PeriodError("grace-invalid");
  const grace = graceMinutes as number;
  if (given.type === "Month") {
    if (!validYear(given.year) || !Number.isInteger(given.month) || (given.month as number) < 1 || (given.month as number) > 12) throw new PeriodError("year-invalid");
    return { type: "Month", ...monthRange(given.year, given.month as number), graceMinutes: grace };
  }
  if (given.type === "Quarter") {
    if (!validYear(given.year) || !Number.isInteger(given.quarter) || (given.quarter as number) < 1 || (given.quarter as number) > 4) throw new PeriodError("year-invalid");
    return { type: "Quarter", ...quarterRange(given.year, given.quarter as number), graceMinutes: grace };
  }
  if (given.type === "Custom") {
    if (!isCalendarDate(given.start) || !isCalendarDate(given.end) || !inYears(given.start) || !inYears(given.end)) throw new PeriodError("dates-invalid");
    if (given.end < given.start) throw new PeriodError("end-before-start");
    if (daySpan(given.start, given.end) > MAX_CUSTOM_DAYS) throw new PeriodError("range-too-long");
    return { type: "Custom", start: given.start, end: given.end, graceMinutes: grace };
  }
  throw new PeriodError("type-invalid");
}

export function periodsModule(db: Database) {
  const calendar = calendarModule(db);
  async function listPeriods(): Promise<Period[]> {
    const { rows } = await db.query<PeriodRow>(`SELECT ${PERIOD_COLUMNS} FROM public.hrms_evaluation_periods ORDER BY start_date DESC, id DESC`);
    return rows.map(toPeriod);
  }

  async function overlapping(start: string, end: string): Promise<{ id: number; name: string } | undefined> {
    const { rows } = await db.query<PeriodRow>(
      `SELECT ${PERIOD_COLUMNS} FROM public.hrms_evaluation_periods WHERE kind = 'Company' AND daterange(start_date, end_date, '[]') && daterange($1::date, $2::date, '[]') ORDER BY start_date LIMIT 1`, [start, end]);
    return rows[0] && { id: rows[0].id, name: periodName(rows[0]) };
  }

  /** Opens a company-wide period. Month and Quarter fill the dates; an overlapping period is refused, naming the one it overlaps. */
  async function openPeriod(actor: Actor, input: OpenPeriodInput): Promise<Period> {
    const period = readPeriod(input);
    const clash = await overlapping(period.start, period.end);
    if (clash) throw new PeriodError("overlap", { overlaps: clash });
    try {
      const values: unknown[] = [period.type, period.start, period.end, period.graceMinutes, actor.id, actor.name];
      const audit = performanceAudit(db, actor, values);
      const label = periodName(period);
      values.push(label);
      const labelRef = `$${values.length}`;
      const event = audit.step("performance_period.opened", { type: "performance_period", id: "new", display_name: label }, `${actor.name} opened the ${label} evaluation period.`,
        `(SELECT c.id, c.type, c.start_date, c.end_date, c.grace_minutes FROM created c) src`,
        `jsonb_build_object('target', jsonb_build_object('type', 'performance_period', 'id', src.id::text, 'display_name', ${labelRef}::text),
          'metadata', jsonb_build_object('period_id', src.id, 'period_type', src.type, 'start', src.start_date, 'end', src.end_date, 'grace_minutes', src.grace_minutes))`);
      const { rows } = await db.query<PeriodRow>(`
        WITH created AS (
          INSERT INTO public.hrms_evaluation_periods (type, kind, start_date, end_date, grace_minutes, created_by_id, created_by_name)
          VALUES ($1, 'Company', $2, $3, $4, $5, $6) RETURNING *
        ), logged AS (
          INSERT INTO public.hrms_performance_audit (actor_id, actor_name, action, subject, subject_id, detail)
          SELECT $5, $6, 'period-opened', 'period', id::text, jsonb_build_object('type', type, 'start', start_date, 'end', end_date, 'graceMinutes', grace_minutes) FROM created
        ), audit AS (${event})
        SELECT ${PERIOD_COLUMNS} FROM created`, values);
      await audit.deliver();
      return toPeriod(rows[0]);
    } catch (error) {
      // Two requests at once: the database's exclusion constraint settles it, and the answer still names the other period.
      if (isCode(error, "23P01")) throw new PeriodError("overlap", { overlaps: (await overlapping(period.start, period.end)) ?? { id: 0, name: "another period" } });
      throw error;
    }
  }

  async function requirePeriod(periodId: number): Promise<Period> {
    if (!validId(periodId)) throw new PeriodError("unknown-period");
    const { rows } = await db.query<PeriodRow>(`SELECT ${PERIOD_COLUMNS} FROM public.hrms_evaluation_periods WHERE id = $1`, [periodId]);
    if (!rows[0]) throw new PeriodError("unknown-period");
    return toPeriod(rows[0]);
  }

  async function excusedDaysOf(employeeId: number, periodId: number): Promise<string[]> {
    const { rows } = await db.query<{ date: string }>(`SELECT date::text AS date FROM public.hrms_excused_days WHERE employee_id = $1 AND period_id = $2 ORDER BY date`, [employeeId, periodId]);
    return rows.map((row) => row.date);
  }

  /**
   * Records excused days for one Employee in one period, with who recorded them. Each date must fall inside the period; a date
   * already excused is left as it is. Returns all the Employee's excused days for the period.
   */
  async function excuseDays(actor: Actor, employeeId: number, periodId: number, dates: readonly string[]): Promise<string[]> {
    const period = await requirePeriod(periodId);
    const employee = validId(employeeId) ? (await db.query<{ name: string }>(`SELECT full_name AS name FROM public.hrms_employees WHERE id = $1`, [employeeId])).rows[0] : undefined;
    if (!employee) throw new PeriodError("unknown-employee");
    if (!Array.isArray(dates) || dates.length === 0 || dates.length > MAX_EXCUSED_DAYS_PER_REQUEST || !dates.every((date) => isCalendarDate(date))) throw new PeriodError("dates-invalid");
    if (dates.some((date) => date < period.start || date > period.end)) throw new PeriodError("day-outside-period");
    const values: unknown[] = [employeeId, periodId, [...new Set(dates)], actor.id, actor.name];
    const audit = performanceAudit(db, actor, values);
    // One event for the whole request, listing the dates that were actually added (the first LISTED of them) and how many.
    const event = audit.step("attendance_day.excused", { type: "attendance", id: `${employeeId}:${periodId}`, display_name: `${employee.name} · ${period.name}` },
      `${actor.name} excused days for ${employee.name} in ${period.name}.`,
      `(SELECT count(*)::int AS n, (array_agg(date ORDER BY date))[1:${LISTED}] AS dates FROM added HAVING count(*) > 0) src`,
      `jsonb_build_object('metadata', jsonb_build_object('employee_id', $1::int, 'period_id', $2::int, 'dates', src.dates, 'date_count', src.n))`);
    await db.query(`
      WITH added AS (
        INSERT INTO public.hrms_excused_days (employee_id, period_id, date, recorded_by_id, recorded_by_name)
        SELECT $1, $2, day::date, $4, $5 FROM unnest($3::text[]) AS day ON CONFLICT DO NOTHING RETURNING date
      ), logged AS (
        INSERT INTO public.hrms_performance_audit (actor_id, actor_name, action, subject, subject_id, detail)
        SELECT $4, $5, 'days-excused', 'excused-days', $1::text || ':' || $2::text, jsonb_build_object('employeeId', $1::int, 'periodId', $2::int, 'dates', jsonb_agg(date ORDER BY date)) FROM added HAVING count(*) > 0
      ), audit AS (${event})
      SELECT count(*)::int AS added FROM added`, values);
    await audit.deliver();
    return excusedDaysOf(employeeId, periodId);
  }

  /**
   * An Employee's scheduled days in a period, and their excused days, for scoring. An Employee with no shift is not scorable:
   * they have no scheduled days at all, which is not the same as scheduled for zero. A joiner is scheduled only from their start date.
   */
  async function scheduleFor(employeeId: number, periodId: number): Promise<Schedule> {
    const period = await requirePeriod(periodId);
    if (!validId(employeeId)) throw new PeriodError("unknown-employee");
    const { rows } = await db.query<{ start: string; workingDays: number[] | null }>(`SELECT start_date::text AS start, working_days::int[] AS "workingDays" FROM public.hrms_employees WHERE id = $1`, [employeeId]);
    if (!rows[0]) throw new PeriodError("unknown-employee");
    if (!rows[0].workingDays || rows[0].workingDays.length === 0) return { scorable: false, reason: "no-shift" };
    const closed = await calendar.listNonWorkingDates({ from: period.start, to: period.end });
    return {
      scorable: true,
      scheduledDays: scheduledDays({ periodStart: period.start, periodEnd: period.end, employeeStart: rows[0].start, workingDays: rows[0].workingDays, nonWorkingDates: daysOff(closed) }),
      excusedDays: await excusedDaysOf(employeeId, periodId),
    };
  }

  return { listPeriods, openPeriod, ...calendar, excuseDays, scheduleFor, requirePeriod };
}
