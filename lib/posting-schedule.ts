import { readSchedule, scheduleSummary, type WorkSchedule } from "./work-schedule";
import { shiftError } from "./shift-rule";
import { WEEKDAYS } from "./validators/weekdays";

/**
 * A Job Posting's Work schedule is picked with the same Mon–Fri / Mon–Sat / Custom chips and shift times as an Offer, and saved as its summary text
 * ("Mon–Fri · 9:00 AM – 6:00 PM") in the existing `work_schedule` column, so the Careers page keeps showing plain text. No server imports.
 */
const SUMMARY = /^(.+?) · (\d{1,2}):(\d{2}) (AM|PM) – (\d{1,2}):(\d{2}) (AM|PM)$/;
const dayOf = (short: string) => WEEKDAYS.find((d) => d.short === short)?.day;

const clock = (hours: string, minutes: string, half: string) => {
  const h = Number(hours) % 12 + (half === "PM" ? 12 : 0);
  return `${String(h).padStart(2, "0")}:${minutes}`;
};

/** The schedule a saved summary describes, or null for text that is not one of ours (an older, free-typed schedule). */
export function parseScheduleSummary(text: string | null | undefined): WorkSchedule | null {
  const match = SUMMARY.exec((text ?? "").trim());
  if (!match) return null;
  const days: number[] = [];
  for (const part of match[1].split(", ")) {
    const [from, to] = part.split("–").map(dayOf);
    if (from === undefined || (part.includes("–") && to === undefined)) return null;
    for (let d = from; d <= (part.includes("–") ? (to as number) : from); d += 1) days.push(d);
  }
  const { schedule } = readSchedule({ workDays: days.join(","), shiftStart: clock(match[2], match[3], match[4]), shiftEnd: clock(match[5], match[6], match[7]) });
  return schedule && scheduleSummary(schedule) === text!.trim() ? schedule : null;
}

const field = (data: FormData, name: string) => String(data.get(name) ?? "").trim();

/**
 * What the form says about the schedule: the summary to save, or `invalid` when the picker is half filled. An untouched picker keeps the text the posting
 * already had (`workSchedule`, sent only for an older free-typed schedule), so editing another field never loses it.
 */
export function scheduleFromForm(data: FormData): { text: string | null; invalid: boolean } {
  const values = { workDays: field(data, "workDays"), shiftStart: field(data, "shiftStart"), shiftEnd: field(data, "shiftEnd") };
  if (!values.workDays && !values.shiftStart && !values.shiftEnd) return { text: field(data, "workSchedule") || null, invalid: false };
  const { schedule } = readSchedule(values);
  if (!schedule || postingShiftError(values.shiftStart, values.shiftEnd)) return { text: null, invalid: true };
  return { text: scheduleSummary(schedule), invalid: false };
}

/** A Job Posting shift: see `shiftError`. */
export const postingShiftError = shiftError;
