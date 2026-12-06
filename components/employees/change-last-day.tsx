"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { submitLastDayChange } from "@/app/(hrms)/employee-information/[id]/resignation-actions";
import { lastDayProblem, resignationDay } from "@/lib/resignation-terms";
import { manilaToday } from "./resignation-upload";

type Props = { employeeId: number; name: string; receivedOn: string; lastWorkingDay: string };

/** HR moves the last working day of an active resignation, until it arrives. */
export function ChangeLastDay({ employeeId, name, receivedOn, lastWorkingDay }: Props) {
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(lastWorkingDay);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    const problem = lastDayProblem({ lastWorkingDay: date }, { status: "Active", receivedOn, lastWorkingDay }, manilaToday());
    if (problem) return setError(problem);
    setBusy(true);
    setError(undefined);
    const result = await submitLastDayChange(employeeId, { lastWorkingDay: date });
    setBusy(false);
    if (result.error) return setError(result.error);
    setOpen(false);
  };
  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (next) { setDate(lastWorkingDay); setError(undefined); } }}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="h-auto rounded-lg px-[16px] py-[9px] shadow-none">Change last working day</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Change last working day</DialogTitle>
          <DialogDescription>{name} · now {resignationDay(lastWorkingDay)}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-[6px]">
          <label htmlFor="last-day-new" className="text-[13px] font-medium text-zinc-800">New last working day <span className="text-destructive">*</span></label>
          <input id="last-day-new" type="date" min={manilaToday()} value={date} onChange={(event) => setDate(event.target.value)}
            className="w-full rounded-lg border border-zinc-200 bg-white px-[12px] py-[9px] text-sm text-zinc-900 outline-none focus:border-[#8b5cf6]" />
          <p className="text-xs text-zinc-500">It can be changed until the last working day arrives. The status switches to Resigned after it.</p>
        </div>
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setOpen(false)} className="shadow-none">Cancel</Button>
          <Button type="button" disabled={busy} onClick={submit} className="shadow-none">{busy ? "Saving…" : "Change last working day"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
