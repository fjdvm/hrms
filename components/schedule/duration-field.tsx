"use client";

import { Clock } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CUSTOM, DURATIONS, endAfterChange, endsLabel, pastMidnightMessage, type DurationChoice } from "@/lib/session-duration";
import { cn } from "@/lib/utils";

/**
 * A duration dropdown with the end time it works out ("Ends 3:00 PM"), or a typed end time for "Custom end time".
 * The caller owns the start, the end and the choice; a change here reports the new choice together with the end time it gives.
 */
export function DurationField({
  id,
  label = "Duration",
  start,
  end,
  choice,
  onChange,
  error,
  disabled,
}: {
  id: string;
  label?: string;
  start: string;
  end: string;
  choice: DurationChoice;
  onChange: (choice: DurationChoice, end: string) => void;
  /** The form's own complaint about the end time (for example "End time must be after the start."). */
  error?: string;
  disabled?: boolean;
}) {
  const midnight = pastMidnightMessage(start, choice);
  const message = midnight ?? error;
  const value = choice === CUSTOM ? CUSTOM : String(choice);
  return (
    <div className="flex min-w-0 flex-col gap-[6px]">
      <label htmlFor={id} className="flex gap-[3px] text-[13px] font-medium text-zinc-800">{label}</label>
      <Select value={value} disabled={disabled} onValueChange={(next) => {
        const nextChoice: DurationChoice = next === CUSTOM ? CUSTOM : Number(next);
        onChange(nextChoice, endAfterChange(nextChoice, start, end));
      }}>
        <SelectTrigger id={id} aria-label={label} className={cn("h-auto rounded-lg bg-white px-[12px] py-[9px] shadow-none", message ? "border-destructive" : "border-zinc-200")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {DURATIONS.map((duration) => <SelectItem key={duration.minutes} value={String(duration.minutes)}>{duration.label}</SelectItem>)}
          <SelectItem value={CUSTOM}>Custom end time</SelectItem>
        </SelectContent>
      </Select>
      {choice === CUSTOM && (
        <div className={cn("flex w-full items-center gap-[8px] rounded-lg border bg-white px-[12px] py-[9px] text-sm text-zinc-900 focus-within:border-[#8b5cf6]", message ? "border-destructive" : "border-zinc-200", disabled && "bg-[#fafafa] text-zinc-400")}>
          <input type="time" aria-label="End time" value={end} disabled={disabled} onChange={(event) => onChange(CUSTOM, event.target.value)} className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
          <Clock className="size-4 shrink-0 text-zinc-500" aria-hidden />
        </div>
      )}
      {message ? <p role="alert" className="text-xs text-destructive">{message}</p> : end && <p className="text-xs text-zinc-500">{endsLabel(end)}</p>}
    </div>
  );
}
