import { isCalendarDate } from "../performance-calendar";

/**
 * Turns the biometric scanner's Attendance Logs sheet into one time-in and one time-out per person and day. Pure: it takes the sheet's
 * text cells and returns what it found, with no database, clock or network.
 *
 * The layout it reads (one block per person):
 *   - somewhere above, the period as text, "2026-11-01 ~ 2026-11-27";
 *   - a header row of day numbers across the columns (1, 2, 3, ...);
 *   - a row naming the person: "ID:" then the device's number, "Name:" then the first name;
 *   - under it, rows whose day cells hold that day's punches, separated by line breaks. The first punch is the time-in and the last is
 *     the time-out; one punch is a time-in only.
 * A day number belongs to the period's first month and rolls into the next month when it falls before the period's first day.
 * Nothing is guessed: a cell that holds anything besides times is rejected for that day, with the reason.
 */

export type DayRow = { date: string; timeIn: string; timeOut: string | null };
export type DayRejection = { date: string | null; reason: "outside-period" | "invalid-time" | "invalid-date" };
export type ScannerPerson = {
  /** The device's number as printed, digits only. Null when what was printed is not a number a Biometric ID can be. */
  deviceId: string | null;
  firstName: string;
  days: DayRow[];
  rejected: DayRejection[];
};
export type ScannerFile = { from: string; to: string; people: ScannerPerson[] };

const PERIOD = /(\d{4}-\d{2}-\d{2})\s*(?:~|to)\s*(\d{4}-\d{2}-\d{2})/i;
const TIME = /(?<!\d)([01]?\d|2[0-3]):([0-5]\d)(?!\d)/g;
const DIGITS = /^[0-9]{1,12}$/;

const trim = (cell: string) => cell.replace(/\s+/g, " ").trim();
const pad = (value: number) => String(value).padStart(2, "0");

/** The period named in the sheet, or null. */
function findPeriod(cells: string[][]): { from: string; to: string } | null {
  for (const row of cells) for (const cell of row) {
    const match = PERIOD.exec(cell);
    if (match && isCalendarDate(match[1]) && isCalendarDate(match[2]) && match[1] <= match[2]) return { from: match[1], to: match[2] };
  }
  return null;
}

/** The person named on a row ("ID:" then a number, "Name:" then a first name), or null when the row does not name one. */
function personOn(row: string[]): { deviceId: string | null; firstName: string } | null {
  let id: string | undefined;
  let name = "";
  row.forEach((raw, index) => {
    const cell = trim(raw);
    const joined = /^id\s*:\s*(.+)$/i.exec(cell);
    if (/^id\s*:?$/i.test(cell)) id = trim(row.slice(index + 1).find((next) => trim(next)) ?? "");
    else if (joined) id = joined[1];
    const named = /^name\s*:\s*(.+)$/i.exec(cell);
    if (/^name\s*:?$/i.test(cell)) name = trim(row.slice(index + 1).find((next) => trim(next)) ?? "");
    else if (named) name = named[1];
  });
  if (id === undefined) return null;
  return { deviceId: DIGITS.test(id) ? id : null, firstName: name.slice(0, 60) };
}

/** A header row of day numbers: at least three cells, each a whole number from 1 to 31, increasing, with one wrap into the next month (28 29 30 1 2). Returns column to day. */
function dayColumns(row: string[]): Map<number, number> | null {
  const found = new Map<number, number>();
  let last = 0;
  let wrapped = false;
  for (let index = 0; index < row.length; index += 1) {
    const cell = trim(row[index]);
    if (!/^[0-9]{1,2}$/.test(cell)) continue;
    const day = Number(cell);
    if (day < 1 || day > 31) return null;
    if (day <= last) {
      if (wrapped || last < 28) return null;
      wrapped = true;
    }
    found.set(index, day);
    last = day;
  }
  return found.size >= 3 ? found : null;
}

/** The calendar date a day number means in a period, or null when no real date in it has that number. */
function dateOf(period: { from: string; to: string }, day: number): string | null {
  const [year, month, startDay] = period.from.split("-").map(Number);
  const candidates = day >= startDay ? [[year, month]] : [[month === 12 ? year + 1 : year, month === 12 ? 1 : month + 1]];
  for (const [y, m] of candidates) {
    const date = `${y}-${pad(m)}-${pad(day)}`;
    if (isCalendarDate(date)) return date;
  }
  return null;
}

const WEEKDAY = /^(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)[a-z]*\.?$/i;
/** A row of weekday names under the day numbers (Sun Mon Tue ...): the real export prints one, and it holds no punches. */
const isWeekdayRow = (row: string[]) => {
  const filled = row.map(trim).filter(Boolean);
  return filled.length >= 3 && filled.every((cell) => WEEKDAY.test(cell));
};

/** The punches in one cell, as "HH:MM" in order, or null when the cell holds anything else. An empty cell has none. */
function punchesIn(cell: string): string[] | null {
  const text = cell.trim();
  if (!text) return [];
  const times = [...text.matchAll(TIME)].map((match) => `${pad(Number(match[1]))}:${match[2]}`);
  return text.replace(TIME, "").replace(/[\s,;]/g, "") === "" ? times : null;
}

/** Reads a recognised scanner sheet. Returns null when it has no period or names nobody, so the file is not a scanner export. */
export function parseScannerLogs(cells: string[][]): ScannerFile | null {
  const period = findPeriod(cells);
  if (!period) return null;
  const people: ScannerPerson[] = [];
  let columns: Map<number, number> | null = null;
  let current: { person: ScannerPerson; punches: Map<number, string[]>; bad: Set<number> } | null = null;

  const close = () => {
    if (!current) return;
    const { person, punches, bad } = current;
    for (const [day, times] of punches) {
      const date = dateOf(period, day);
      if (!date || date < period.from || date > period.to) { person.rejected.push({ date, reason: "outside-period" }); continue; }
      const sorted = [...new Set(times)].sort();
      person.days.push({ date, timeIn: sorted[0], timeOut: sorted.length > 1 ? sorted[sorted.length - 1] : null });
    }
    for (const day of bad) person.rejected.push({ date: dateOf(period, day), reason: "invalid-time" });
    person.days.sort((a, b) => a.date.localeCompare(b.date));
    people.push(person);
    current = null;
  };

  for (const row of cells) {
    const header = dayColumns(row);
    if (header) {
      // The real export prints a person's "ID / Name" row first and the day numbers under it, so numbers that arrive before any punch belong to the person already open.
      if (!current || current.punches.size > 0 || current.bad.size > 0) close();
      columns = header;
      continue;
    }
    if (isWeekdayRow(row)) continue;
    const named = personOn(row);
    if (named) { close(); current = { person: { ...named, days: [], rejected: [] }, punches: new Map(), bad: new Set() }; continue; }
    if (!current || !columns) continue;
    for (const [column, day] of columns) {
      const punches = punchesIn(row[column] ?? "");
      if (punches === null) current.bad.add(day);
      else if (punches.length) current.punches.set(day, [...(current.punches.get(day) ?? []), ...punches]);
    }
  }
  close();
  return people.length === 0 ? null : { ...period, people };
}
