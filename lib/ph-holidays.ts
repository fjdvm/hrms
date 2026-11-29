import Holidays from "date-holidays";

/**
 * The Philippine holidays of a year: a thin mapping over the maintained `date-holidays` library, so nobody keeps a list of dates by hand.
 * Server only: the library is about 12 MB and must never reach a browser bundle. No network is used.
 *
 * What the library cannot know is a one-off proclamation (an extra special day) or the real date of Eid, which depends on moon sighting and is
 * announced late. Eid dates are therefore flagged `estimated`, and HR adds or corrects a day in the Company calendar when it is proclaimed.
 *
 * The library's data is licensed CC-BY-SA-4.0; see docs/third-party-notices.md. The pinned version is exported so the seeding audit entry can
 * record which data a calendar was filled from, and a test fails when it differs from the installed one.
 */

export type HolidayKind = "Regular" | "Special non-working" | "Special working";
export const HOLIDAY_KINDS: readonly HolidayKind[] = ["Regular", "Special non-working", "Special working"];
export const HOLIDAY_LIBRARY = { name: "date-holidays", version: "3.39.2" } as const;

/** One holiday of the year. `notes` names any other holiday on the same date; `estimated` marks a date the library calculates (Eid). */
export type Holiday = { date: string; name: string; kind: HolidayKind; notes?: string; estimated?: true };
/** What the library returns for one day, reduced to the fields used here. */
export type LibraryItem = { date: string; name: string; type: string; rule?: string; note?: string };
export type HolidaySource = (year: number) => readonly LibraryItem[];
export type HolidaysForYear = { year: number; holidays: Holiday[] };

let library: Holidays | undefined;
const fromLibrary: HolidaySource = (year) => (library ??= new Holidays("PH")).getHolidays(year);

/**
 * The kind of a library day, or null when it is not a day off: `public` is Regular (Easter Sunday is dropped, it is a Sunday), `optional` is
 * Special non-working (this includes Chinese New Year), `observance` is dropped unless it is noted as a Special working day.
 */
export function kindOf(item: Pick<LibraryItem, "name" | "type" | "rule" | "note">): HolidayKind | null {
  if (item.type === "public") return item.rule === "easter" || item.name === "Easter Sunday" ? null : "Regular";
  if (item.type === "optional") return "Special non-working";
  if (item.type === "observance" && item.note === "Special working day") return "Special working";
  return null;
}

/** The names the Figma and HR use, where the library words them differently; any other name passes through. */
const NAMES: Readonly<Record<string, string>> = {
  "Day of Valor": "Araw ng Kagitingan", "Easter Saturday": "Black Saturday", "Labour Day": "Labor Day", "National Heroes' Day": "National Heroes Day",
  "Feast of the Immaculate Conception of the Blessed Virgin Mary": "Immaculate Conception",
  "End of Ramadan (Eid al-Fitr)": "Eid'l Fitr", "Feast of the Sacrifice (Eid al-Adha)": "Eid'l Adha",
};
const nameOf = (raw: string) => { const straight = raw.replace(/[‘’]/g, "'"); return NAMES[straight] ?? straight; };
/** Islamic-calendar rules ("1 Shawwal", "10 Dhu al-Hijjah"): calculated, not announced. */
const isEstimated = (rule?: string) => !!rule && /Muharram|Safar|Rabi|Jumada|Rajab|Sha.?ban|Ramadan|Shawwal|Dhu al-Qi.?dah|Dhu al-Hijjah/i.test(rule);

const isYear = (year: unknown): year is number => typeof year === "number" && Number.isInteger(year) && year >= 1970 && year <= 2100;
const RANK: Record<HolidayKind, number> = { Regular: 0, "Special non-working": 1, "Special working": 2 };
const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The holidays of `year` in date order, mapped from the library (see `kindOf`). When two different holidays share a date one entry is kept, the
 * Regular one first, then Special non-working, then Special working, and between two of the same kind the name that comes first alphabetically;
 * the other names go in `notes` ("Also: Maundy Thursday (Regular)"). The same name twice on one date is one holiday.
 */
export function holidaysForYear(year: number, source: HolidaySource = fromLibrary): HolidaysForYear {
  if (!isYear(year)) throw new RangeError(`Not a year this calendar covers: ${year}`);
  const found = new Map<string, Holiday>();
  for (const item of source(year)) {
    const kind = kindOf(item);
    if (!kind) continue;
    const holiday: Holiday = { date: item.date.slice(0, 10), name: nameOf(item.name), kind, ...(isEstimated(item.rule) ? { estimated: true as const } : {}) };
    found.set(`${holiday.date}|${holiday.name}`, holiday);
  }
  const byDate = new Map<string, Holiday[]>();
  for (const holiday of found.values()) byDate.set(holiday.date, [...(byDate.get(holiday.date) ?? []), holiday]);
  const holidays = [...byDate.entries()].sort(([a], [b]) => byText(a, b)).map(([, group]): Holiday => {
    const [first, ...others] = [...group].sort((a, b) => RANK[a.kind] - RANK[b.kind] || byText(a.name, b.name));
    return others.length ? { ...first, notes: `Also: ${others.map((o) => `${o.name} (${o.kind})`).join("; ")}` } : first;
  });
  return { year, holidays };
}
