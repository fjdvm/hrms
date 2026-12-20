"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { PRESET_DAYS, SCHEDULE_PRESETS, DAY_CHIPS, presetOf, scheduleFormValues, type SchedulePreset, type WorkSchedule } from "@/lib/work-schedule";
import { shiftError } from "@/lib/shift-rule";
import { parseWorkingDays, serializeWorkingDays } from "@/lib/validators/weekdays";

const CHIP = "rounded-full border px-[12px] py-[6px] text-sm transition-colors";
const CHIP_ON = "border-[#8b5cf6] bg-[#f5f3ff] text-[#6d28d9]";
const CHIP_OFF = "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50";
// The Edit employment dialog's look (Figma): square-cornered chips, solid purple when on, and the two times stacked full width.
const CHIP_DIALOG = "rounded-lg px-[14px] py-[9px] text-sm font-medium transition-colors";
const CHIP_DIALOG_ON = "border border-[#5b2a86] bg-[#5b2a86] text-white";
const CHIP_DIALOG_OFF = "border border-[#e4e4e7] bg-white text-[#1f1a2e] hover:bg-zinc-50";
const TIME_BOX = "flex items-center gap-sm rounded-lg border bg-white px-[12px] py-[9px] text-sm text-zinc-900 focus-within:border-[#8b5cf6]";

export type WorkScheduleErrors = Partial<Record<"workDays" | "shiftStart" | "shiftEnd", string>>;
export type WorkScheduleValues = { workDays: string; shiftStart: string; shiftEnd: string };
/** Help lines under the chips (given the chosen preset) and under each time. Without `hints` the picker shows none. */
export type WorkScheduleHints = { chips?: (preset: SchedulePreset | null) => string; start?: string; end?: string };

/**
 * The Work schedule picker, shared by the Offer form and (next) the Employee form: Mon–Fri, Mon–Sat or Custom chips, the Mon–Sun day chips only
 * under Custom, and a start and end time. It submits `workDays` ("1,2,3"), `shiftStart` and `shiftEnd` with its form; the rules are `lib/work-schedule.ts`.
 * `value` is the schedule to start from, or the raw text a failed save left in the form.
 */
export function WorkSchedulePicker({ value, errors = {}, idPrefix = "schedule", appearance = "pill", hints, onChange, shiftRule = false }: {
  value: WorkSchedule | WorkScheduleValues | null; errors?: WorkScheduleErrors; idPrefix?: string; appearance?: "pill" | "dialog"; hints?: WorkScheduleHints;
  /** Called with the three form values after every change, for a parent that keeps them in its own state. */
  onChange?: (values: WorkScheduleValues) => void;
  /** Also check the shift as it is typed: morning start, afternoon end, exactly 9 hours (Offers and Job Postings; Employees are not held to it). */
  shiftRule?: boolean;
}) {
  const initial = value && "days" in value ? scheduleFormValues(value) : (value ?? scheduleFormValues(null));
  const [days, setDays] = useState<number[]>(parseWorkingDays(initial.workDays) ?? []);
  const [start, setStart] = useState(initial.shiftStart);
  const [end, setEnd] = useState(initial.shiftEnd);
  // With nothing chosen yet no chip is on; any other set of days is Custom, shown with its day chips.
  const [custom, setCustom] = useState(days.length > 0 && presetOf(days) === "Custom");
  const preset: SchedulePreset | null = custom ? "Custom" : days.length > 0 ? presetOf(days) : null;

  const report = (nextDays: number[], nextStart: string, nextEnd: string) =>
    onChange?.({ workDays: serializeWorkingDays(nextDays), shiftStart: nextStart, shiftEnd: nextEnd });
  const chooseDays = (next: number[]) => { setDays(next); report(next, start, end); };
  const choose = (next: SchedulePreset) => {
    if (next === "Custom") return setCustom(true);
    setCustom(false);
    chooseDays(PRESET_DAYS[next]);
  };
  const toggle = (day: number) => chooseDays(days.includes(day) ? days.filter((d) => d !== day) : [...days, day].sort((a, b) => a - b));
  const live = shiftRule ? shiftError(start, end) : "";
  const shown = (id: "shiftStart" | "shiftEnd") => errors[id] || (id === "shiftEnd" ? live : "");
  const dialog = appearance === "dialog";
  const chip = (on: boolean) => (dialog ? cn(CHIP_DIALOG, on ? CHIP_DIALOG_ON : CHIP_DIALOG_OFF) : cn(CHIP, on ? CHIP_ON : CHIP_OFF));
  const time = (id: "shiftStart" | "shiftEnd", label: string, current: string, set: (v: string) => void, hint?: string) => (
    <div className="flex min-w-0 flex-1 flex-col gap-[6px]">
      <label htmlFor={`${idPrefix}-${id}`} className="text-xs text-zinc-500">{label}</label>
      <div className={cn(TIME_BOX, shown(id) ? "border-destructive" : "border-zinc-200")}>
        <input id={`${idPrefix}-${id}`} name={id} type="time" value={current} aria-invalid={shown(id) ? true : undefined}
          onChange={(e) => { set(e.target.value); report(days, id === "shiftStart" ? e.target.value : start, id === "shiftEnd" ? e.target.value : end); }}
          className="min-w-0 flex-1 bg-transparent text-sm text-zinc-900 outline-none" />
      </div>
      {shown(id) && <p role="alert" className="text-xs text-destructive">{shown(id)}</p>}
      {hint && <p className="text-xs text-zinc-500">{hint}</p>}
    </div>
  );

  return (
    <div className="flex flex-col gap-md">
      <input type="hidden" name="workDays" value={serializeWorkingDays(days)} />
      <div role="group" aria-label="Schedule" className="flex flex-wrap gap-[8px]">
        {SCHEDULE_PRESETS.map((name) => (
          <button key={name} type="button" aria-pressed={preset === name} onClick={() => choose(name)} className={chip(preset === name)}>{name}</button>
        ))}
      </div>
      {preset === "Custom" && (
        <div role="group" aria-label="Working days" className="flex flex-wrap gap-[8px]">
          {DAY_CHIPS.map(({ day, short }) => (
            <button key={day} type="button" aria-pressed={days.includes(day)} onClick={() => toggle(day)} className={chip(days.includes(day))}>{short}</button>
          ))}
        </div>
      )}
      {errors.workDays && <p role="alert" className="text-xs text-destructive">{errors.workDays}</p>}
      {hints?.chips && <p className="text-xs text-zinc-500">{hints.chips(preset)}</p>}
      <div className={cn("flex flex-col gap-md", !dialog && "sm:flex-row sm:gap-[12px]")}>
        {time("shiftStart", "Start time", start, setStart, hints?.start)}
        {time("shiftEnd", "End time", end, setEnd, hints?.end)}
      </div>
    </div>
  );
}
