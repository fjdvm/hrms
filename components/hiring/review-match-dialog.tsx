"use client";

import { useState } from "react";
import { Lock, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useTrackedTransition } from "@/hooks/use-loading-bar";
import { confirmPreviousEmployee, dismissPreviousEmployee } from "@/app/(hrms)/applicants/[id]/previous-employee-actions";
import { formatOfferDate } from "@/lib/offer-view";
import { matchedOnLabel, type FlagSummary } from "@/lib/previous-employee-terms";
import { initialsOf } from "@/lib/hiring-mock";

const ROW = "flex gap-[12px] text-[13px]";
export const employedPeriod = (flag: Pick<FlagSummary, "startDate" | "endDate">) => `${formatOfferDate(flag.startDate)} – ${flag.endDate ? formatOfferDate(flag.endDate) : "present"}`;

/** HR reviews a name match: who it is, the dates and the hints. Confirming or dismissing is the only way out; nothing here says how the employment ended. */
export function ReviewMatchDialog({ applicationId, applicantName, jobTitle, flag, open, onOpenChange }: { applicationId: number; applicantName: string; jobTitle: string; flag: FlagSummary; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [error, setError] = useState<string>();
  const [busy, startDecide] = useTrackedTransition();
  const decide = (run: typeof confirmPreviousEmployee) => startDecide(async () => {
    const result = await run(applicationId, flag.id);
    if (result.error) return setError(result.error);
    onOpenChange(false);
  });
  return (
    <Dialog open={open} onOpenChange={(next) => { onOpenChange(next); if (next) setError(undefined); }}>
      <DialogContent className="max-h-[calc(100dvh-32px)] overflow-y-auto sm:max-w-[580px]">
        <DialogHeader>
          <DialogTitle>Possible previous employee</DialogTitle>
          <DialogDescription>{applicantName} applied for {jobTitle}</DialogDescription>
        </DialogHeader>
        <div className="flex gap-[10px] border border-amber-200 bg-amber-50 px-[14px] py-[12px] text-[13px] text-amber-900">
          <TriangleAlert aria-hidden className="mt-[2px] size-4 shrink-0" />
          <p>{flag.source === "manual" ? "HR linked this application to a former employee." : "The name on this application matches a former employee."} Only you and other HR staff can see this.</p>
        </div>
        <div className="flex flex-col gap-[10px] border border-[#ebebeb] bg-white px-[16px] py-[14px]">
          <div className="flex items-center gap-[10px]">
            <span aria-hidden className="flex size-[32px] items-center justify-center rounded-full bg-[#efe6f8] text-xs font-semibold text-[#5b2a86]">{initialsOf(flag.name)}</span>
            <div className="flex flex-col"><p className="text-sm font-semibold text-zinc-900">{flag.name}</p><p className="text-xs text-zinc-500">{flag.employeeNumber} · {flag.position} · {flag.branch}</p></div>
          </div>
          <div className={ROW}><span className="flex-1 text-zinc-500">Employed</span><span className="font-medium text-zinc-900">{employedPeriod(flag)}</span></div>
          <div className={ROW}><span className="flex-1 text-zinc-500">Matched on</span><span className="font-medium text-zinc-900">{matchedOnLabel(flag.source)}</span></div>
          {flag.source === "name" && <div className={ROW}><span className="flex-1 text-zinc-500">Same mobile number</span><span className={flag.sameMobile ? "font-medium text-green-800" : "font-medium text-zinc-900"}>{flag.sameMobile ? "Yes" : "No"}</span></div>}
        </div>
        <p className="flex items-start gap-[8px] border border-[#ebebeb] bg-[#fafafa] px-[14px] py-[12px] text-xs text-zinc-500"><Lock aria-hidden className="mt-px size-3.5 shrink-0" />Confirm that this is the same person to see how the employment ended and whether they can be rehired.</p>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter className="items-center sm:justify-between">
          <p className="text-xs text-zinc-500">Dismissing is permanent for this application</p>
          <div className="flex gap-[8px]">
            <Button type="button" variant="outline" disabled={busy} className="shadow-none" onClick={() => decide(dismissPreviousEmployee)}>Not the same person</Button>
            <Button type="button" disabled={busy} className="shadow-none" onClick={() => decide(confirmPreviousEmployee)}>This is the same person</Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
