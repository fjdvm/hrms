"use client";

import { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { nonWorkingDayFor } from "@/app/(hrms)/training/date-actions";
import type { TrainingDate } from "@/lib/company-calendar";
import { trainingDayNote } from "@/lib/training-calendar";

/**
 * The Company calendar's entry on the date being chosen, or none. It looks the date up when the date changes (a user action, never on a timer) and keeps
 * only the answer for the date now in the field, so a slow answer for an earlier date cannot show. A lookup that fails shows nothing: the note never blocks a save.
 * Pass an empty date to look nothing up.
 */
export function useNonWorkingDay(date: string): TrainingDate | null {
  const [found, setFound] = useState<{ date: string; day: TrainingDate | null }>();
  useEffect(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    let current = true;
    nonWorkingDayFor(date).then((result) => { if (current && result.ok) setFound({ date, day: result.day }); }, () => {});
    return () => { current = false; };
  }, [date]);
  return found?.date === date ? found.day : null;
}

/** The amber note under the date row when the date is a day off on the Company calendar: nothing is rendered otherwise, so the form does not shift. A Special working day has none. */
export function NonWorkingNote({ day }: { day: TrainingDate | null }) {
  const text = day && trainingDayNote(day);
  if (!text) return null;
  return (
    <div role="note" className="flex items-start gap-[8px] rounded-lg bg-[#fdf1d8] px-[12px] py-[10px] text-[13px] leading-[19px] text-[#8a5a00]">
      <AlertTriangle className="mt-[2px] size-4 shrink-0" aria-hidden />
      <p className="flex-1">{text}</p>
    </div>
  );
}
