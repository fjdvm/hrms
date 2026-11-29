import type { CalendarEntry, HolidayKind } from "./company-calendar";

/**
 * What the Company calendar page says about each date, as pure functions: the Type column, the second line under the date (who set it, and whether it is an
 * estimate), the line for a Special working day and the note about the seeded holidays. No database and no clock.
 */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Holiday · Regular", "Holiday · Special non-working", "Closure" or "Other": the kind follows a Holiday only. */
export const calendarTypeText = (entry: Pick<CalendarEntry, "type" | "kind">) => (entry.type === "Holiday" && entry.kind ? `Holiday · ${entry.kind}` : entry.type);

/**
 * The second line under a date: "Set by HRMS" for a seeded date, "Set by HRMS · Estimated" while a seeded date is still an estimate (an edit by HR clears the mark),
 * and "Added 10 Nov by Ada Okafor" for a date HR added.
 */
export function calendarSourceLine(entry: Pick<CalendarEntry, "source" | "estimated" | "addedOn" | "addedByName">): string {
  if (entry.source === "system") return entry.estimated ? "Set by HRMS · Estimated" : "Set by HRMS";
  return `Added ${Number(entry.addedOn.slice(8, 10))} ${MONTHS[Number(entry.addedOn.slice(5, 7)) - 1]} by ${entry.addedByName}`;
}

/** A Special working day is listed on the calendar, but nobody is off: it is still a scheduled day. */
export const STILL_SCHEDULED = "Still a scheduled day";
export const isSpecialWorking = (entry: Pick<CalendarEntry, "type" | "kind">) => entry.type === "Holiday" && entry.kind === "Special working";

/** What each Holiday kind means, under the choice in the Add and Edit dialog. */
export const KIND_HELP: Record<HolidayKind, string> = {
  Regular: "A holiday set by law. Counted as a non-working date.",
  "Special non-working": "A special day declared by proclamation. Counted as a non-working date.",
  "Special working": "Listed on the calendar, but people still work: it stays a scheduled day.",
};

/**
 * The note under the table when HRMS filled the calendar with the Philippine holidays, or null when no date was set by HRMS: the years it filled, that Eid is an estimate
 * until it is announced, and that HR adds a one-off day when it is proclaimed.
 */
export function seededNote(entries: readonly Pick<CalendarEntry, "source" | "date">[]): string | null {
  const years = [...new Set(entries.filter((entry) => entry.source === "system").map((entry) => entry.date.slice(0, 4)))].sort();
  if (years.length === 0) return null;
  const when = years.length === 1 ? years[0] : `${years.slice(0, -1).join(", ")} and ${years.at(-1)}`;
  return `HRMS added the Philippine holidays for ${when} from a maintained holiday library. Eid'l Fitr and Eid'l Adha are estimates until they are announced: correct them here, and add any one-off day when it is proclaimed. Dates added by HRMS can be edited or removed.`;
}
