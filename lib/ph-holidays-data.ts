import type { YearlyLists } from "./ph-holidays";

/**
 * The holidays the government sets each year, which the law does not fix: Eid'l Fitr, Eid'l Adha, Chinese New Year, and the extra special
 * non-working or special working days. The team adds a year here once, after the official proclamation for it is out, with the dates and kinds
 * confirmed in the holiday-list human ticket (#538). Every entry names where it came from.
 *
 * One key per year, present only once the proclamation exists. A year with no key is "not published": `holidaysForYear` then returns only the
 * dates the law fixes, and the Company calendar tells HR to add the rest by hand. A year with an empty list is published with nothing extra.
 *
 * It is empty until #538 confirms the 2026 entries, so nothing here is a guess.
 *
 *   2026: [
 *     { date: "2026-03-20", name: "Eid'l Fitr", kind: "Regular", source: "Proclamation No. …" },
 *   ],
 */
export const YEARLY_LISTS: YearlyLists = {};
