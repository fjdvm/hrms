"use client";

import { useState } from "react";
import { WorkSchedulePicker } from "@/components/hiring/work-schedule-picker";
import { parseScheduleSummary, postingShiftError } from "@/lib/posting-schedule";
import { scheduleFormValues } from "@/lib/work-schedule";

/**
 * A Job Posting's Work schedule: the Offer's Mon–Fri / Mon–Sat / Custom chips and shift times. It submits `workDays`, `shiftStart` and `shiftEnd`; the
 * server saves their summary text. A schedule typed freely before this picker is kept as it is (sent as `workSchedule`) until a schedule is picked.
 */
export function PostingScheduleField({ saved }: { saved: string | null | undefined }) {
  const schedule = parseScheduleSummary(saved);
  const earlier = saved?.trim() && !schedule ? saved.trim() : null;
  const [shiftError, setShiftError] = useState("");
  // Checked as the times change, not on Save.
  const check = (event: React.ChangeEvent<HTMLDivElement>) => {
    const form = (event.target as HTMLElement).closest("form");
    const read = (name: string) => String((form?.elements.namedItem(name) as HTMLInputElement | null)?.value ?? "");
    setShiftError(postingShiftError(read("shiftStart"), read("shiftEnd")));
  };
  return (
    <div className="flex flex-col gap-[8px]" onChange={check}>
      <WorkSchedulePicker value={schedule ? scheduleFormValues(schedule) : null} idPrefix="posting-schedule" />
      {shiftError && <p role="alert" className="text-xs text-destructive">{shiftError}</p>}
      {earlier && (
        <>
          <input type="hidden" name="workSchedule" value={earlier} />
          <p className="text-xs text-[#71717a]">Earlier text: {earlier}. Choosing a schedule above replaces it.</p>
        </>
      )}
    </div>
  );
}
