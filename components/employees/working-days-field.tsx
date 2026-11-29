"use client";

import { ChevronDown } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { WEEKDAYS, formatWorkingDays, parseWorkingDays, serializeWorkingDays } from "@/lib/validators/weekdays";
import { ERROR_BORDER, INPUT_BOX } from "./edit-field-styles";

/** Working days: a field that reads "Mon, Tue, Wed" and opens a short list of days to tick, with a chevron like any select. Held as "1,2,3". */
export function WorkingDaysField({ id, value, disabled, invalid, describedBy, onChange }: { id: string; value: string; disabled: boolean; invalid: boolean; describedBy?: string; onChange: (value: string) => void }) {
  const days = parseWorkingDays(value) ?? [];
  const toggle = (day: number, on: boolean) => onChange(serializeWorkingDays(on ? [...days, day] : days.filter((d) => d !== day)));
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" id={id} disabled={disabled} aria-describedby={describedBy}
          className={`flex ${INPUT_BOX} items-center justify-between gap-[8px] border text-left disabled:opacity-50 ${invalid ? ERROR_BORDER : ""}`}>
          <span className="min-w-0 truncate">{days.length ? formatWorkingDays(days) : <span className="text-zinc-400">Choose days</span>}</span>
          <ChevronDown aria-hidden className="size-[16px] shrink-0 text-zinc-500" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="flex w-[220px] flex-col gap-[8px] p-[12px]">
        {WEEKDAYS.map(({ day, short }) => (
          <label key={day} className="flex cursor-pointer items-center gap-[8px] text-sm">
            <Checkbox checked={days.includes(day)} onCheckedChange={(on) => toggle(day, on === true)} aria-label={short} />
            {short}
          </label>
        ))}
      </PopoverContent>
    </Popover>
  );
}
