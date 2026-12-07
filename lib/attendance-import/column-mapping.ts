import { isCalendarDate } from "../performance-calendar";
import type { DayRejection, DayRow, ScannerFile, ScannerPerson } from "./scanner-parser";
import type { Table } from "./table-reader";

/** Which column (by position) means what. The first three are required; Time out may be left out. Anything else in the file is ignored. */
export type Mapping = { biometricId: number; date: number; timeIn: number; timeOut: number | null };

/** What the columns can be used as, in the order the dialog offers them. */
export const COLUMN_USES = [
  { key: "biometricId", label: "Biometric ID", required: true },
  { key: "date", label: "Date", required: true },
  { key: "timeIn", label: "Time in", required: true },
  { key: "timeOut", label: "Time out", required: false },
] as const;

const squash = (heading: string) => heading.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
/** The key a remembered mapping is stored under: the file's headings, normalised and in order. Same headings, same mapping. */
export const signatureOf = (headers: readonly string[]): string => headers.map(squash).join("|").slice(0, 2000);

/** A mapping the dialog or a stored row sent, checked: whole numbers inside the table, required ones present, no column used twice. Null when it is not usable. */
export function checkMapping(value: unknown, columnCount: number): Mapping | null {
  const given = (value ?? {}) as Partial<Record<keyof Mapping, unknown>>;
  const column = (item: unknown) => (typeof item === "number" && Number.isInteger(item) && item >= 0 && item < columnCount ? item : null);
  const biometricId = column(given.biometricId), date = column(given.date), timeIn = column(given.timeIn);
  const timeOut = given.timeOut === null || given.timeOut === undefined ? null : column(given.timeOut);
  if (biometricId === null || date === null || timeIn === null || (given.timeOut !== null && given.timeOut !== undefined && timeOut === null)) return null;
  const used = [biometricId, date, timeIn, ...(timeOut === null ? [] : [timeOut])];
  return new Set(used).size === used.length ? { biometricId, date, timeIn, timeOut } : null;
}

/** A starting point from the headings, only where one heading clearly names a use. HR still confirms; nothing is applied without Continue. */
export function suggestMapping(headers: readonly string[]): Partial<Mapping> {
  const find = (pattern: RegExp, taken: number[]) => {
    const index = headers.findIndex((heading, at) => !taken.includes(at) && pattern.test(squash(heading)));
    return index === -1 ? undefined : index;
  };
  const taken: number[] = [];
  const pick = (pattern: RegExp) => { const index = find(pattern, taken); if (index !== undefined) taken.push(index); return index; };
  return { biometricId: pick(/(biometric|employee (no|number|id)|emp\.? ?(no|id)|^id$|user ?id)/), date: pick(/^(date|day)\b|\bdate\b/), timeIn: pick(/(time ?in|clock ?in|^in$|^in\b|check ?in)/), timeOut: pick(/(time ?out|clock ?out|^out$|^out\b|check ?out)/) };
}

const DATE = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/;
const TIME = /^([01]?\d|2[0-3]):([0-5]\d)$/;
const DIGITS = /^[0-9]{1,12}$/;
const pad = (value: string) => value.padStart(2, "0");

/** A date as written, YYYY-MM-DD or YYYY/MM/DD, as "YYYY-MM-DD". Anything else, and any date that does not exist, is null: it is rejected, never reinterpreted. */
export function dateText(cell: string): string | null {
  const match = DATE.exec(cell.trim());
  if (!match) return null;
  const date = `${match[1]}-${pad(match[2])}-${pad(match[3])}`;
  return isCalendarDate(date) ? date : null;
}
/** A time as written, H:MM or HH:MM, as "HH:MM"; anything else is null. */
export function timeText(cell: string): string | null {
  const match = TIME.exec(cell.trim());
  return match ? `${pad(match[1])}:${match[2]}` : null;
}

/**
 * Reads a table through HR's mapping into the same shape a scanner export has, so the matching, preview and save are one path. People are the
 * Biometric IDs the file holds; the file has no names, so none is shown. A row with a bad date or time becomes a rejection with its reason
 * (the row is never repaired), and the period is the first to the last valid date. Null when no row has a valid date.
 */
export function applyMapping(table: Table, mapping: Mapping): ScannerFile | null {
  const people = new Map<string, ScannerPerson>();
  const unusable: ScannerPerson = { deviceId: null, firstName: "", days: [], rejected: [] };
  let from = "", to = "";
  for (const row of table.rows) {
    const id = (row[mapping.biometricId] ?? "").trim();
    const date = dateText(row[mapping.date] ?? "");
    const person = DIGITS.test(id) ? people.get(id) ?? people.set(id, { deviceId: id, firstName: "", days: [], rejected: [] }).get(id)! : unusable;
    if (date === null) { person.rejected.push({ date: null, reason: "invalid-date" } satisfies DayRejection); continue; }
    if (!from || date < from) from = date;
    if (!to || date > to) to = date;
    const timeIn = timeText(row[mapping.timeIn] ?? "");
    const rawOut = mapping.timeOut === null ? "" : (row[mapping.timeOut] ?? "").trim();
    const timeOut = rawOut ? timeText(rawOut) : null;
    if (timeIn === null || (rawOut && timeOut === null)) { person.rejected.push({ date, reason: "invalid-time" }); continue; }
    person.days.push({ date, timeIn, timeOut } satisfies DayRow);
  }
  if (!from) return null;
  const all = [...people.values()];
  if (unusable.days.length + unusable.rejected.length > 0) all.push(unusable);
  return { from, to, people: all };
}
