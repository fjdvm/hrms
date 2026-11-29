import type { Database } from "./database";
import type { Holiday } from "./ph-holidays";

/**
 * Fills one year of the Company calendar from a list of holidays, once. Plain SQL over the `Database` seam, with no library import, so the
 * `date-holidays` mapping stays in `calendar-fill.ts` and this part can be tested with any list. It runs as one statement:
 *
 * - the year is claimed in `hrms_calendar_seeded_years` first; a year that is already there changes nothing, so a date HR later removes or edits is never
 *   brought back or overwritten, and two requests at once cannot both fill it;
 * - the holidays are written as `source = system` rows with their kind (`estimated` on the Eid dates), and a date that already has a row, such as one HR
 *   added by hand, keeps its row, so a manual date wins;
 * - an entry in `hrms_performance_audit` (`calendar-seeded`) records the year, the dates added and the holiday library's name and version, so a calendar
 *   can be traced to the data it came from.
 *
 * Runs from a server action, a server component or `scripts/seed-calendar.mjs`, never in a browser. Node runs the script over this file with its types
 * stripped, so it imports types only.
 */

export type SeedActor = { id: string; name: string };
export type SeedResult = { year: number; /** Dates written. */ added: number; /** Holidays left out because the date already had a row. */ skipped: number; alreadySeeded: boolean };

export async function seedCalendarYear(
  db: Pick<Database, "query">,
  input: { year: number; holidays: readonly Holiday[]; library: { name: string; version: string }; actor: SeedActor },
): Promise<SeedResult> {
  const { year, holidays, library, actor } = input;
  if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new Error(`Cannot seed the calendar for year ${year}`);
  const rows = holidays.map((holiday) => ({ day: holiday.date, name: holiday.name, kind: holiday.kind, estimated: holiday.estimated === true, notes: holiday.notes ?? null }));
  if (rows.some((row) => !row.day.startsWith(`${year}-`))) throw new Error(`A holiday is outside ${year}`);
  const result = await db.query<{ claimed: number; added: number }>(`
    WITH claimed AS (
      INSERT INTO public.hrms_calendar_seeded_years (year, library_name, library_version, seeded_by_id, seeded_by_name)
      VALUES ($1::int, $2::text, $3::text, $4::text, $5::text) ON CONFLICT (year) DO NOTHING RETURNING year
    ), added AS (
      INSERT INTO public.hrms_company_calendar (date, name, type, holiday_kind, source, estimated, notes, created_by_id, created_by_name)
      SELECT h.day::date, h.name, 'Holiday', h.kind, 'system', h.estimated, h.notes, 'system', 'HRMS'
      FROM jsonb_to_recordset($6::jsonb) AS h(day text, name text, kind text, estimated boolean, notes text)
      WHERE EXISTS (SELECT 1 FROM claimed)
      ON CONFLICT (date) DO NOTHING RETURNING id
    ), logged AS (
      INSERT INTO public.hrms_performance_audit (actor_id, actor_name, action, subject, subject_id, detail)
      SELECT $4::text, $5::text, 'calendar-seeded', 'calendar', $1::int::text,
        jsonb_build_object('year', $1::int, 'added', (SELECT count(*)::int FROM added), 'library', jsonb_build_object('name', $2::text, 'version', $3::text))
      FROM claimed
    )
    SELECT (SELECT count(*)::int FROM claimed) AS claimed, (SELECT count(*)::int FROM added) AS added`,
  [year, library.name, library.version, actor.id, actor.name, JSON.stringify(rows)]);
  const { claimed, added } = result.rows[0];
  return { year, added, skipped: claimed ? rows.length - added : 0, alreadySeeded: claimed === 0 };
}
