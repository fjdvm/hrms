import { isCalendarDate } from "./performance-calendar";
import { YEARLY_LISTS } from "./ph-holidays-data";

/**
 * The Philippine holidays of a year, as pure functions over "YYYY-MM-DD" strings: no database, no clock, no network. Two sources are merged.
 *
 *  - Computed, because the law fixes them: the fixed-date holidays, National Heroes Day (the last Monday of August) and Holy Week (from the
 *    date of Easter). They are right for any year without upkeep.
 *  - Listed, because the government sets them each year: the bundled list in `ph-holidays-data.ts`, added to once a year after the proclamation.
 *
 * The kind of each holiday (Regular, Special non-working, Special working) is what the law and the proclamation say; the human ticket for the
 * holiday list (#538) confirms them before release.
 */

export type HolidayKind = "Regular" | "Special non-working" | "Special working";
export const HOLIDAY_KINDS: readonly HolidayKind[] = ["Regular", "Special non-working", "Special working"];

/** One holiday of the year. `notes` names any other holiday that falls on the same date. */
export type Holiday = { date: string; name: string; kind: HolidayKind; notes?: string };
/** One entry of the bundled yearly list; `source` says which proclamation it comes from. */
export type YearlyEntry = { date: string; name: string; kind: HolidayKind; source: string };
export type YearlyLists = Readonly<Record<number, readonly YearlyEntry[]>>;
export type HolidaysForYear = { year: number; holidays: Holiday[]; /** False when the government's list for this year is not in the bundle, so only the computed dates are here. */ listPublished: boolean };

const MS_PER_DAY = 86_400_000;
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (year: number, month: number, day: number) => `${year}-${pad(month)}-${pad(day)}`;
const shift = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * MS_PER_DAY).toISOString().slice(0, 10);

/** Easter Sunday of a Gregorian year (the anonymous Gregorian algorithm). */
export function easterSunday(year: number): string {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return iso(year, month, day);
}

/** The last Monday of August: count back from the 31st by the days since Monday. */
const lastMondayOfAugust = (year: number) => iso(year, 8, 31 - ((new Date(Date.UTC(year, 7, 31)).getUTCDay() + 6) % 7));

const FIXED: readonly (readonly [month: number, day: number, name: string, kind: HolidayKind])[] = [
  [1, 1, "New Year's Day", "Regular"], [4, 9, "Araw ng Kagitingan", "Regular"], [5, 1, "Labor Day", "Regular"], [6, 12, "Independence Day", "Regular"],
  [8, 21, "Ninoy Aquino Day", "Special non-working"], [11, 1, "All Saints' Day", "Special non-working"], [11, 30, "Bonifacio Day", "Regular"],
  [12, 8, "Immaculate Conception", "Special non-working"], [12, 25, "Christmas Day", "Regular"], [12, 30, "Rizal Day", "Regular"], [12, 31, "New Year's Eve", "Special non-working"],
];

/** The holidays the law fixes, in the order that breaks a tie on one date: fixed dates first, then National Heroes Day, then Holy Week. */
function computed(year: number): Holiday[] {
  const easter = easterSunday(year);
  return [
    ...FIXED.map(([month, day, name, kind]) => ({ date: iso(year, month, day), name, kind })),
    { date: lastMondayOfAugust(year), name: "National Heroes Day", kind: "Regular" as const },
    { date: shift(easter, -3), name: "Maundy Thursday", kind: "Regular" as const },
    { date: shift(easter, -2), name: "Good Friday", kind: "Regular" as const },
    { date: shift(easter, -1), name: "Black Saturday", kind: "Special non-working" as const },
  ];
}

const isYear = (year: unknown): year is number => typeof year === "number" && Number.isInteger(year) && year >= 1583 && year <= 9999;

/** Throws a RangeError naming the first problem in one year's entries: a date outside the year or not a date, an unknown kind, no name or source, or a repeat. */
function checkEntries(year: number, entries: readonly YearlyEntry[]): void {
  const seen = new Set<string>();
  for (const entry of entries) {
    const where = `Yearly holiday list ${year}`;
    if (typeof entry.name !== "string" || entry.name.trim() === "") throw new RangeError(`${where}: an entry has no name`);
    if (!isCalendarDate(entry.date)) throw new RangeError(`${where}: ${entry.name} has ${String(entry.date)}, which is not a date`);
    if (!entry.date.startsWith(`${year}-`)) throw new RangeError(`${where}: ${entry.name} is on ${entry.date}, which is outside ${year}`);
    if (!HOLIDAY_KINDS.includes(entry.kind)) throw new RangeError(`${where}: ${entry.name} has the kind "${String(entry.kind)}", which is not a holiday kind`);
    if (typeof entry.source !== "string" || entry.source.trim() === "") throw new RangeError(`${where}: ${entry.name} has no source`);
    const key = `${entry.date}|${entry.name.trim().toLowerCase()}`;
    if (seen.has(key)) throw new RangeError(`${where}: ${entry.name} on ${entry.date} appears twice`);
    seen.add(key);
  }
}

/** Checks every year of a list (the bundled one is checked by a test). */
export function checkYearlyList(lists: YearlyLists): void {
  for (const [year, entries] of Object.entries(lists)) {
    if (!isYear(Number(year))) throw new RangeError(`Yearly holiday list: ${year} is not a year`);
    checkEntries(Number(year), entries);
  }
}

const RANK: Record<HolidayKind, number> = { Regular: 0, "Special non-working": 1, "Special working": 2 };

/**
 * The holidays of `year` in date order. A listed entry with the same date and name as a computed one replaces it (the proclamation has the last word).
 * When two different holidays share a date, one entry is kept, the Regular one first, then Special non-working, then Special working (a tie keeps the
 * one that comes first: fixed dates, National Heroes Day, Holy Week, then the list), and the other names go in `notes`.
 */
export function holidaysForYear(year: number, lists: YearlyLists = YEARLY_LISTS): HolidaysForYear {
  if (!isYear(year)) throw new RangeError(`Not a year this calendar covers: ${year}`);
  const listed = lists[year];
  if (listed) checkEntries(year, listed);
  const candidates = new Map<string, Holiday>();
  for (const holiday of [...computed(year), ...(listed ?? []).map(({ date, name, kind }) => ({ date, name, kind }))]) candidates.set(`${holiday.date}|${holiday.name.trim().toLowerCase()}`, holiday);
  const byDate = new Map<string, Holiday[]>();
  for (const holiday of candidates.values()) byDate.set(holiday.date, [...(byDate.get(holiday.date) ?? []), holiday]);
  const holidays = [...byDate.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, group]): Holiday => {
    const [first, ...others] = group.map((holiday, index) => ({ holiday, index })).sort((a, b) => RANK[a.holiday.kind] - RANK[b.holiday.kind] || a.index - b.index).map((x) => x.holiday);
    return others.length ? { ...first, notes: `Also: ${others.map((o) => `${o.name} (${o.kind})`).join("; ")}` } : { ...first };
  });
  return { year, holidays, listPublished: listed !== undefined };
}
