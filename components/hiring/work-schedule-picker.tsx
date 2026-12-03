"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { PRESET_DAYS, SCHEDULE_PRESETS, DAY_CHIPS, presetOf, scheduleFormValues, type SchedulePreset, type WorkSchedule } from "@/lib/work-schedule";
import { parseWorkingDays, serializeWorkingDays } from "@/lib/validators/weekdays";

const CHIP = "rounded-full border px-[12px] py-[6px] text-sm transition-colors";
const CHIP_ON = "border-[#8b5cf6] bg-[#f5f3ff] text-[#6d28d9]";
const CHIP_OFF = "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50";
const TIME_BOX = "flex items-center gap-sm rounded-lg border bg-white px-[12px] py-[9px] text-sm text-zinc-900 focus-within:border-[#8b5cf6]";

export type WorkScheduleErrors = Partial<Record<"workDays" | "shiftStart" | "shiftEnd", string>>;

/**
 * The Work schedule picker, shared by the Offer form and (next) the Employee form: Mon–Fri, Mon–Sat or Custom chips, the Mon–Sun day chips only
 * under Custom, and a start and end time. It submits `workDays` ("1,2,3"), `shiftStart` and `shiftEnd` with its form; the rules are `lib/work-schedule.ts`.
 * `value` is the schedule to start from, or the raw text a failed save left in the form.
 */
export function WorkSchedulePicker({ value, errors = {}, idPrefix = "schedule" }: { value: WorkSchedule | { workDays: string; shiftStart: string; shiftEnd: string } | null; errors?: WorkScheduleErrors; idPrefix?: string }) {
  const initial = value && "days" in value ? scheduleFormValues(value) : (value ?? scheduleFormValues(null));
  const [days, setDays] = useState<number[]>(parseWorkingDays(initial.workDays) ?? []);
  const [start, setStart] = useState(initial.shiftStart);
  const [end, setEnd] = useState(initial.shiftEnd);
  // With nothing chosen yet no chip is on; any other set of days is Custom, shown with its day chips.
  const [custom, setCustom] = useState(days.length > 0 && presetOf(days) === "Custom");
  const preset: SchedulePreset | null = custom ? "Custom" : days.length > 0 ? presetOf(days) : null;

  const choose = (next: SchedulePreset) => {
    if (next === "Custom") return setCustom(true);
    setCustom(false);
    setDays(PRESET_DAYS[next]);
  };
  const toggle = (day: number) => setDays((now) => (now.includes(day) ? now.filter((d) => d !== day) : [...now, day].sort((a, b) => a - b)));
  const time = (id: "shiftStart" | "shiftEnd", label: string, current: string, set: (v: string) => void) => (
    <div className="flex min-w-0 flex-1 flex-col gap-[6px]">
      <label htmlFor={`${idPrefix}-${id}`} className="text-xs text-zinc-500">{label}</label>
      <div className={cn(TIME_BOX, errors[id] ? "border-destructive" : "border-zinc-200")}>
        <input id={`${idPrefix}-${id}`} name={id} type="time" value={current} onChange={(e) => set(e.target.value)} aria-invalid={errors[id] ? true : undefined}
          className="min-w-0 flex-1 bg-transparent text-sm text-zinc-900 outline-none" />
      </div>
      {errors[id] && <p role="alert" className="text-xs text-destructive">{errors[id]}</p>}
    </div>
  );

  return (
    <div className="flex flex-col gap-md">
      <input type="hidden" name="workDays" value={serializeWorkingDays(days)} />
      <div role="group" aria-label="Schedule" className="flex flex-wrap gap-[8px]">
        {SCHEDULE_PRESETS.map((name) => (
          <button key={name} type="button" aria-pressed={preset === name} onClick={() => choose(name)} className={cn(CHIP, preset === name ? CHIP_ON : CHIP_OFF)}>{name}</button>
        ))}
      </div>
      {preset === "Custom" && (
        <div role="group" aria-label="Working days" className="flex flex-wrap gap-[8px]">
          {DAY_CHIPS.map(({ day, short }) => (
            <button key={day} type="button" aria-pressed={days.includes(day)} onClick={() => toggle(day)} className={cn(CHIP, days.includes(day) ? CHIP_ON : CHIP_OFF)}>{short}</button>
          ))}
        </div>
      )}
      {errors.workDays && <p role="alert" className="text-xs text-destructive">{errors.workDays}</p>}
      <div className="flex flex-col gap-md sm:flex-row sm:gap-[12px]">
        {time("shiftStart", "Start time", start, setStart)}
        {time("shiftEnd", "End time", end, setEnd)}
      </div>
    </div>
  );
}
