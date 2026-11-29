import type { Database } from "./database";
import { daySpan, isCalendarDate } from "./performance-calendar";
import { cleanText, hasControlCharacters, nameProblem } from "./validators/text";
import type { Actor } from "./performance-kpis";
import { performanceAudit } from "./performance-audit";
import { PeriodError, inYears, isCode, validId } from "./performance-period-shared";

/**
 * The company calendar of non-working dates: one list for the whole company, applied to every Evaluation period a date falls in. A Holiday also
 * has a kind (Regular, Special non-working or Special working); a Closure or Other has none. A row is `system` when HRMS filled it and `manual`
 * when HR typed it, and `estimated` marks a seeded date whose real date is announced late (Eid), until an edit by HR clears the flag. The date
 * rules themselves are pure functions in `performance-calendar.ts`; the Staff member and the database come from the Performance seam.
 */

export type CalendarType = "Holiday" | "Closure" | "Other";
export type HolidayKind = "Regular" | "Special non-working" | "Special working";
export type CalendarSource = "system" | "manual";
export type CalendarEntry = {
  id: number; date: string; name: string; type: CalendarType;
  /** Set for a Holiday, null for a Closure or Other. */
  kind: HolidayKind | null; source: CalendarSource;
  /** True on a seeded date that is an estimate. Only seeding sets it; an edit by HR clears it. */
  estimated: boolean;
  notes: string | null; addedByName: string; /** The Manila date it was added. */ addedOn: string;
};
/** What the add and edit functions take. There is no `source` or `estimated` here: only seeding can set them. */
export type CalendarInput = { date: string; name: string; type: string; kind?: string | null; notes?: string | null };
export type CalendarCounts = Record<CalendarType, number>;
/**
 * What the Training screens may know about a calendar date: when, what it is called, whether it is a Holiday, Closure or Other and, for a Holiday, its kind, so a
 * Special working day can be told from a day off (a Closure or Other has no kind, and is a day off). Nothing about who added it, its notes, its source or the audit trail.
 */
export type TrainingDate = { date: string; name: string; type: CalendarType; kind: HolidayKind | null };
/** The lookup for Training covers at most a year, like a Custom period; a calendar view needs weeks, not decades. */
export const MAX_LOOKUP_DAYS = 366;

export const CALENDAR_TYPES: readonly CalendarType[] = ["Holiday", "Closure", "Other"];
export const HOLIDAY_KINDS: readonly HolidayKind[] = ["Regular", "Special non-working", "Special working"];
export const NAME_MAX_LENGTH = 100;
export const NOTES_MAX_LENGTH = 500;

const COLUMNS = `id, date::text AS date, name, type, holiday_kind AS kind, source, estimated, notes, created_by_name AS "addedByName", (created_at AT TIME ZONE 'Asia/Manila')::date::text AS "addedOn"`;

/** Reads and checks a company-calendar entry: a real date, a cleaned name, one of the three types, a kind for a Holiday only, and optional notes. */
export function readCalendarEntry(input: CalendarInput): { date: string; name: string; type: CalendarType; kind: HolidayKind | null; notes: string | null } {
  const given = (input ?? {}) as Record<string, unknown>;
  if (!isCalendarDate(given.date) || !inYears(given.date)) throw new PeriodError("date-invalid");
  if (typeof given.name !== "string" || hasControlCharacters(given.name)) throw new PeriodError("name-characters");
  const name = cleanText(given.name);
  const problem = nameProblem(name, NAME_MAX_LENGTH);
  if (problem === "empty") throw new PeriodError("name-empty");
  if (problem === "too-long") throw new PeriodError("name-too-long");
  if (problem === "characters") throw new PeriodError("name-characters");
  if (typeof given.type !== "string" || !(CALENDAR_TYPES as readonly string[]).includes(given.type)) throw new PeriodError("calendar-type-invalid");
  const type = given.type as CalendarType;
  const asked = given.kind === undefined || given.kind === null ? null : given.kind;
  let kind: HolidayKind | null = null;
  if (type === "Holiday") {
    if (asked === null) throw new PeriodError("holiday-kind-required");
    if (typeof asked !== "string" || !(HOLIDAY_KINDS as readonly string[]).includes(asked)) throw new PeriodError("holiday-kind-invalid");
    kind = asked as HolidayKind;
  } else if (asked !== null) {
    throw new PeriodError("holiday-kind-not-allowed");
  }
  let notes: string | null = null;
  if (given.notes !== undefined && given.notes !== null) {
    if (typeof given.notes !== "string" || hasControlCharacters(given.notes)) throw new PeriodError("notes-invalid");
    const cleaned = cleanText(given.notes);
    if (cleaned.length > NOTES_MAX_LENGTH) throw new PeriodError("notes-invalid");
    notes = cleaned || null;
  }
  return { date: given.date, name, type, kind, notes };
}

/**
 * Whether a calendar date takes a day off the schedule. A Special working holiday is listed on the calendar but people still work and are scored
 * on it; every other Holiday (Regular, Special non-working), Closure and Other date is a day off.
 */
export const isDayOff = (entry: Pick<CalendarEntry, "type" | "kind">) => !(entry.type === "Holiday" && entry.kind === "Special working");

/** The dates that are really off, in the form `scheduledDays` takes: a Special working date is not in it. */
export const daysOff = (entries: readonly Pick<CalendarEntry, "date" | "type" | "kind">[]): string[] => entries.filter(isDayOff).map((entry) => entry.date);

export function calendarModule(db: Database) {
  const entryOf = async (id: number): Promise<CalendarEntry | undefined> => {
    if (!validId(id)) return undefined;
    return (await db.query<CalendarEntry>(`SELECT ${COLUMNS} FROM public.hrms_company_calendar WHERE id = $1`, [id])).rows[0];
  };

  async function listNonWorkingDates(range?: { from: string; to: string }): Promise<CalendarEntry[]> {
    if (range && (!isCalendarDate(range.from) || !isCalendarDate(range.to) || range.to < range.from)) throw new PeriodError("dates-invalid");
    const { rows } = await db.query<CalendarEntry>(`
      SELECT ${COLUMNS} FROM public.hrms_company_calendar
      WHERE $1::date IS NULL OR date BETWEEN $1::date AND $2::date ORDER BY date`, [range?.from ?? null, range?.to ?? null]);
    return rows;
  }

  /**
   * The calendar's dates for the Training screens: those in a range, or the one on a single date. Read-only, and only the fields of `TrainingDate`.
   * Access (Training or Performance) is decided at the Performance seam, so Training code never reads the table.
   */
  async function nonWorkingDatesFor(input: { from: string; to: string } | { date: string }): Promise<TrainingDate[]> {
    const given = (input ?? {}) as Record<string, unknown>;
    const [from, to] = "date" in given ? [given.date, given.date] : [given.from, given.to];
    if (!isCalendarDate(from) || !isCalendarDate(to) || !inYears(from) || !inYears(to) || to < from || daySpan(from, to) > MAX_LOOKUP_DAYS) throw new PeriodError("dates-invalid");
    const { rows } = await db.query<TrainingDate>(`
      SELECT date::text AS date, name, type, holiday_kind AS kind FROM public.hrms_company_calendar WHERE date BETWEEN $1::date AND $2::date ORDER BY date`, [from, to]);
    return rows;
  }

  /** How many dates there are of each type, over the whole calendar or only the dates in a range. */
  async function countNonWorkingDates(range?: { from: string; to: string }): Promise<CalendarCounts> {
    if (range && (!isCalendarDate(range.from) || !isCalendarDate(range.to) || range.to < range.from)) throw new PeriodError("dates-invalid");
    const { rows } = await db.query<{ type: CalendarType; n: number }>(`
      SELECT type, count(*)::int AS n FROM public.hrms_company_calendar
      WHERE $1::date IS NULL OR date BETWEEN $1::date AND $2::date GROUP BY type`, [range?.from ?? null, range?.to ?? null]);
    const counts: CalendarCounts = { Holiday: 0, Closure: 0, Other: 0 };
    for (const row of rows) counts[row.type] = row.n;
    return counts;
  }

  /** Adds a non-working date to the company calendar, as a manual entry that is not an estimate. The same date cannot be added twice. */
  async function addNonWorkingDate(actor: Actor, input: CalendarInput): Promise<CalendarEntry> {
    const entry = readCalendarEntry(input);
    const taken = async () => (await db.query<{ name: string }>(`SELECT name FROM public.hrms_company_calendar WHERE date = $1`, [entry.date])).rows[0]?.name;
    const existing = await taken();
    if (existing) throw new PeriodError("date-taken", { existing });
    try {
      const values: unknown[] = [entry.date, entry.name, entry.type, entry.notes, actor.id, actor.name, entry.kind];
      const audit = performanceAudit(db, actor, values);
      // The calendar date is the readable target; the name and notes are Staff-typed text, so they stay out of the metadata.
      const event = audit.step("non_working_date.added", { type: "non_working_date", id: "new", display_name: entry.date }, `${actor.name} added ${entry.date} to the company calendar.`,
        `(SELECT a.id, a.date, a.type, a.holiday_kind FROM added a) src`,
        `jsonb_build_object('target', jsonb_build_object('type', 'non_working_date', 'id', src.id::text, 'display_name', src.date::text), 'metadata', jsonb_build_object('entry_id', src.id, 'date', src.date, 'date_type', src.type, 'date_kind', src.holiday_kind))`);
      const { rows } = await db.query<CalendarEntry>(`
        WITH added AS (
          INSERT INTO public.hrms_company_calendar (date, name, type, notes, created_by_id, created_by_name, holiday_kind) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *
        ), logged AS (
          INSERT INTO public.hrms_performance_audit (actor_id, actor_name, action, subject, subject_id, detail)
          SELECT $5, $6, 'non-working-date-added', 'calendar', id::text, jsonb_build_object('date', date, 'name', name, 'type', type, 'kind', holiday_kind) FROM added
        ), audit AS (${event})
        SELECT ${COLUMNS} FROM added`, values);
      await audit.deliver();
      return rows[0];
    } catch (error) {
      if (isCode(error, "23505")) throw new PeriodError("date-taken", { existing: (await taken()) ?? entry.name });
      throw error;
    }
  }

  /**
   * Edits a non-working date. An evaluation already submitted keeps the scheduled days it was submitted with, so this changes
   * only what is still being worked on. The new date must not already be on the calendar. An edit by HR clears `estimated`: HR has
   * corrected or confirmed the date. The row keeps its `source`.
   */
  async function updateNonWorkingDate(actor: Actor, id: number, input: CalendarInput): Promise<CalendarEntry> {
    const entry = readCalendarEntry(input);
    const before = await entryOf(id);
    if (!before) throw new PeriodError("unknown-entry");
    const clash = (await db.query<{ name: string }>(`SELECT name FROM public.hrms_company_calendar WHERE date = $1 AND id <> $2`, [entry.date, id])).rows[0];
    if (clash) throw new PeriodError("date-taken", { existing: clash.name });
    try {
      const values: unknown[] = [id, entry.date, entry.name, entry.type, entry.notes, actor.id, actor.name,
        JSON.stringify({ date: before.date, name: before.name, type: before.type, kind: before.kind, notes: before.notes }), entry.kind];
      const audit = performanceAudit(db, actor, values);
      values.push(before.date);
      const beforeRef = `$${values.length}`;
      const event = audit.step("non_working_date.updated", { type: "non_working_date", id: String(id), display_name: entry.date }, `${actor.name} updated ${before.date} on the company calendar.`,
        `(SELECT c.id, c.date, c.type, c.holiday_kind FROM changed c) src`,
        `jsonb_build_object('target', jsonb_build_object('type', 'non_working_date', 'id', src.id::text, 'display_name', src.date::text),
          'metadata', jsonb_build_object('entry_id', src.id, 'date', src.date, 'date_before', ${beforeRef}::text, 'date_type', src.type, 'date_kind', src.holiday_kind))`);
      const { rows } = await db.query<CalendarEntry>(`
        WITH changed AS (
          UPDATE public.hrms_company_calendar SET date = $2, name = $3, type = $4, notes = $5, holiday_kind = $9, estimated = false WHERE id = $1 RETURNING *
        ), logged AS (
          INSERT INTO public.hrms_performance_audit (actor_id, actor_name, action, subject, subject_id, detail)
          SELECT $6, $7, 'non-working-date-updated', 'calendar', id::text, jsonb_build_object('before', $8::jsonb, 'after', jsonb_build_object('date', date, 'name', name, 'type', type, 'kind', holiday_kind, 'notes', notes)) FROM changed
        ), audit AS (${event})
        SELECT ${COLUMNS} FROM changed`, values);
      if (!rows[0]) throw new PeriodError("unknown-entry");
      await audit.deliver();
      return rows[0];
    } catch (error) {
      if (isCode(error, "23505")) throw new PeriodError("date-taken", { existing: entry.name });
      throw error;
    }
  }

  /** Removes a non-working date from the company calendar, recording who removed it and what it was. */
  async function removeNonWorkingDate(actor: Actor, id: number): Promise<void> {
    const before = await entryOf(id);
    if (!before) throw new PeriodError("unknown-entry");
    const values: unknown[] = [id, actor.id, actor.name];
    const audit = performanceAudit(db, actor, values);
    const event = audit.step("non_working_date.removed", { type: "non_working_date", id: String(id), display_name: before.date }, `${actor.name} removed ${before.date} from the company calendar.`,
      `(SELECT r.id, r.date, r.type, r.holiday_kind FROM removed r) src`,
      `jsonb_build_object('metadata', jsonb_build_object('entry_id', src.id, 'date', src.date, 'date_type', src.type, 'date_kind', src.holiday_kind))`);
    await db.query(`
      WITH removed AS (DELETE FROM public.hrms_company_calendar WHERE id = $1 RETURNING *), logged AS (
        INSERT INTO public.hrms_performance_audit (actor_id, actor_name, action, subject, subject_id, detail)
        SELECT $2, $3, 'non-working-date-removed', 'calendar', id::text, jsonb_build_object('date', date, 'name', name, 'type', type, 'kind', holiday_kind) FROM removed
      ), audit AS (${event})
      SELECT id FROM removed`, values);
    await audit.deliver();
  }

  return { listNonWorkingDates, nonWorkingDatesFor, countNonWorkingDates, addNonWorkingDate, updateNonWorkingDate, removeNonWorkingDate };
}
