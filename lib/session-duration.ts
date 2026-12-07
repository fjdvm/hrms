/**
 * Start time plus a duration instead of a typed end time, for Interviews and Trainings. Pure: the end time is still what is
 * stored, checked for conflicts, shown in invites and used for reminders; this only works it out from the start.
 */

export const DURATIONS = [
  { minutes: 30, label: "30 min" },
  { minutes: 45, label: "45 min" },
  { minutes: 60, label: "1 h" },
  { minutes: 90, label: "1.5 h" },
  { minutes: 120, label: "2 h" },
  { minutes: 180, label: "3 h" },
] as const;

export const CUSTOM = "custom" as const;
export type DurationChoice = number | typeof CUSTOM;

export const DEFAULT_INTERVIEW_MINUTES = 60;
export const DEFAULT_TRAINING_MINUTES = 120;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const pad = (value: number) => String(value).padStart(2, "0");
const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** "15:00" -> "3:00 PM". */
export function clock12(time: string): string {
  const hours = Number(time.slice(0, 2));
  return `${hours % 12 || 12}:${time.slice(3, 5)} ${hours < 12 ? "AM" : "PM"}`;
}

/** The end time for a start and a duration. `pastMidnight` is true, and `end` empty, when it would run into the next day. */
export function endTimeFor(start: string, minutes: number): { end: string; pastMidnight: boolean } {
  if (!TIME.test(start)) return { end: "", pastMidnight: false };
  const total = toMinutes(start) + minutes;
  if (total >= 24 * 60) return { end: "", pastMidnight: true };
  return { end: `${pad(Math.floor(total / 60))}:${pad(total % 60)}`, pastMidnight: false };
}

/** The listed duration between two times, or "custom" when it is not a listed one (or the end is not after the start). Null while either is empty. */
export function choiceFor(start: string, end: string): DurationChoice | null {
  if (!TIME.test(start) || !TIME.test(end)) return null;
  const minutes = toMinutes(end) - toMinutes(start);
  return DURATIONS.some((duration) => duration.minutes === minutes) ? minutes : CUSTOM;
}

/** The choice a form opens with: the one matching a saved start and end, else the default for a new one. */
export const initialChoice = (start: string, end: string, defaultMinutes: number): DurationChoice => choiceFor(start, end) ?? defaultMinutes;

/** The end time after the start or the choice changes. A custom end stays as typed; a listed duration works it out (empty if past midnight or no start yet). */
export const endAfterChange = (choice: DurationChoice, start: string, currentEnd: string): string =>
  choice === CUSTOM ? currentEnd : endTimeFor(start, choice).end;

export const endsLabel = (end: string) => `Ends ${clock12(end)}`;

export const durationLabel = (minutes: number) => DURATIONS.find((duration) => duration.minutes === minutes)?.label ?? `${minutes} min`;

/** Why a listed duration from this start is refused, or undefined when it ends the same day. */
export function pastMidnightMessage(start: string, choice: DurationChoice): string | undefined {
  if (choice === CUSTOM || !endTimeFor(start, choice).pastMidnight) return undefined;
  return `${durationLabel(choice)} from ${clock12(start)} would end after midnight. Choose an earlier start or a shorter duration.`;
}
