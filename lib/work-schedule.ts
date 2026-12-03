import { compactWorkingDays } from "./employee-employment";
import { formatClockTime, isAfter, isClockTime } from "./validators/time";
import { WEEKDAYS, isWorkingDays, parseWorkingDays, serializeWorkingDays } from "./validators/weekdays";

/**
 * The Work schedule an Offer carries (and #595 reuses for an Employee): working days as ISO weekdays (1 = Monday ... 7 = Sunday), and one shift,
 * "HH:MM" on the 24-hour clock, the same on every working day. No database or server imports, so the picker (a client component) can use it.
 */
export type WorkSchedule = { days: number[]; start: string; end: string };

export const SCHEDULE_PRESETS = ["Mon–Fri", "Mon–Sat", "Custom"] as const;
export type SchedulePreset = (typeof SCHEDULE_PRESETS)[number];
/** Presets fill the days; there is no "Every day" preset. Custom shows the Mon–Sun chips instead. */
export const PRESET_DAYS: Record<Exclude<SchedulePreset, "Custom">, number[]> = { "Mon–Fri": [1, 2, 3, 4, 5], "Mon–Sat": [1, 2, 3, 4, 5, 6] };

/** The preset these days make: Mon–Fri or Mon–Sat when they are exactly that, otherwise Custom. */
export function presetOf(days: readonly number[]): SchedulePreset {
  const sorted = [...new Set(days)].sort((a, b) => a - b).join();
  return (Object.entries(PRESET_DAYS).find(([, set]) => set.join() === sorted)?.[0] as SchedulePreset | undefined) ?? "Custom";
}

export const DAY_CHIPS = WEEKDAYS;
export const SCHEDULE_MESSAGES = {
  days: "Choose at least one working day.",
  start: "Enter the start time.",
  end: "Enter the end time.",
  order: "The end time must be after the start time. Night shifts are not supported yet.",
} as const;
export type ScheduleProblems = Partial<Record<"days" | "start" | "end", string>>;

/** Why this schedule cannot be saved, per field; empty when it can. Accepts anything, so the form and the server share it. */
export function scheduleProblems(schedule: unknown): ScheduleProblems {
  const { days, start, end } = (schedule && typeof schedule === "object" ? schedule : {}) as Record<string, unknown>;
  const problems: ScheduleProblems = {};
  if (!isWorkingDays(days)) problems.days = SCHEDULE_MESSAGES.days;
  if (!isClockTime(start)) problems.start = SCHEDULE_MESSAGES.start;
  if (!isClockTime(end)) problems.end = SCHEDULE_MESSAGES.end;
  else if (isClockTime(start) && !isAfter(end, start)) problems.end = SCHEDULE_MESSAGES.order;
  return problems;
}

/** "Mon–Sat · 6:00 AM – 2:00 PM". Only for a valid schedule. */
export const scheduleSummary = ({ days, start, end }: WorkSchedule) => `${compactWorkingDays(days)} · ${formatClockTime(start)} – ${formatClockTime(end)}`;

/** A schedule as the form holds it: days "1,2,3" and the two times, all text. Null while any of it is missing or invalid. */
export function readSchedule(values: { workDays: string; shiftStart: string; shiftEnd: string }): { schedule: WorkSchedule | null; problems: ScheduleProblems } {
  const candidate = { days: parseWorkingDays(values.workDays), start: values.shiftStart.trim(), end: values.shiftEnd.trim() };
  const problems = scheduleProblems(candidate);
  return { schedule: Object.keys(problems).length > 0 ? null : (candidate as WorkSchedule), problems };
}

export const scheduleFormValues = (schedule: WorkSchedule | null) => ({
  workDays: schedule ? serializeWorkingDays(schedule.days) : "", shiftStart: schedule?.start ?? "", shiftEnd: schedule?.end ?? "",
});
