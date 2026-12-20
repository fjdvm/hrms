/**
 * The client has no night shifts and every shift is exactly 9 hours: it starts in the morning, ends in the afternoon or evening, and runs 9 hours
 * (for example 9:00 AM to 6:00 PM). One rule for Job Postings and Offers. Client-safe: no server imports.
 */
export const SHIFT_HOURS = 9;

const minutesOf = (time: string) => { const [h, m] = time.split(":").map(Number); return h * 60 + m; };

/** The reason a start and end ("HH:mm") are not an allowed shift, or "" when they are (or when either is not filled in yet). */
export function shiftError(start: string, end: string): string {
  if (!/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) return "";
  const from = minutesOf(start);
  const to = minutesOf(end);
  if (from >= 12 * 60) return "The start time must be in the morning (AM).";
  if (to < 12 * 60) return "The end time must be in the afternoon or evening (PM).";
  if (to - from !== SHIFT_HOURS * 60) return `A shift must be exactly ${SHIFT_HOURS} hours long, for example 9:00 AM to 6:00 PM.`;
  return "";
}
