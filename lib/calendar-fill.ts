import type { Database } from "./database";
import { seedCalendarYear, type SeedActor, type SeedResult } from "./calendar-seeding.ts";
import { HOLIDAY_LIBRARY, holidaysForYear, type HolidaysForYear } from "./ph-holidays.ts";

/**
 * "Fill this year": reads the Philippine holidays of a year from the holiday module (a mapping over `date-holidays`) and writes them to the Company
 * calendar once. This is the only file that joins the library to the calendar, and it is server only: the library is about 12 MB and must never reach a
 * browser bundle (`tests/calendar-seeding-server-only.test.ts` fails if a client component can reach it). The imports carry `.ts` because
 * `scripts/seed-calendar.mjs` runs this file with Node's type stripping.
 */
export async function fillCalendarYear(
  db: Pick<Database, "query">, year: number, actor: SeedActor, source: (year: number) => HolidaysForYear = holidaysForYear,
): Promise<SeedResult> {
  // A year that is already seeded needs no holiday list, so opening the Company calendar costs one small query once the year is filled.
  const seeded = await db.query<{ year: number }>(`SELECT year FROM public.hrms_calendar_seeded_years WHERE year = $1::int`, [year]);
  if (seeded.rows[0]) return { year, added: 0, skipped: 0, alreadySeeded: true };
  return seedCalendarYear(db, { year, holidays: source(year).holidays, library: HOLIDAY_LIBRARY, actor });
}
