import { scheduleProblems, type WorkSchedule } from "../work-schedule";
import { WEEKDAYS } from "../validators/weekdays";

const DAY = new Map<string, number>(WEEKDAYS.map(({ day, short }) => [short.toLowerCase(), day]));
const DASH = /[\u2010-\u2015-]/;

/** One piece of the days part: "Mon" or "Mon–Fri" (a hyphen or an en dash). Null when it is neither. */
function daysOfPart(part: string): number[] | null {
  const bits = part.trim().toLowerCase().split(DASH).map((bit) => bit.trim());
  const from = DAY.get(bits[0]);
  if (bits.length === 1) return from ? [from] : null;
  const to = bits.length === 2 ? DAY.get(bits[1]) : undefined;
  if (!from || !to || to < from) return null;
  return Array.from({ length: to - from + 1 }, (_, index) => from + index);
}

/**
 * A shift as HR types it in one cell: the working days, then the times, like "Mon–Fri 08:00–17:00" or "Mon, Wed, Fri 06:00-14:00". The days are
 * three-letter names, singly or as ranges; the times are on the 24-hour clock. Checked by the Work schedule rules, never repaired; null when it is not one.
 */
export function parseShift(text: string): WorkSchedule | null {
  const match = /^(.+?)\s+(\d{1,2}:\d{2})\s*(?:[\u2010-\u2015-]|to)\s*(\d{1,2}:\d{2})$/i.exec(text.trim());
  if (!match) return null;
  const parts = match[1].split(",").map(daysOfPart);
  if (parts.some((part) => part === null)) return null;
  const pad = (time: string) => time.padStart(5, "0");
  const schedule = { days: [...new Set(parts.flat() as number[])].sort((a, b) => a - b), start: pad(match[2]), end: pad(match[3]) };
  return Object.keys(scheduleProblems(schedule)).length === 0 ? schedule : null;
}
