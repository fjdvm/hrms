"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Lock, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { readPreviousEmployment } from "@/app/(hrms)/applicants/[id]/previous-employee-actions";
import { formatOfferDate } from "@/lib/offer-view";
import { notEligible, type FlagDetails, type FlagSummary } from "@/lib/previous-employee-terms";

const ROW = "flex gap-[12px] text-[13px]";
const period = (d: Pick<FlagDetails, "startDate" | "endDate">) => `${formatOfferDate(d.startDate)} – ${d.endDate ? formatOfferDate(d.endDate) : "present"}`;

/**
 * "Previous employment", after HR confirmed the match: the position, dates, previous status, rehire eligibility and remark, for Staff holding Employee
 * Information. The reason for leaving is never shown. A warning shows only for a person marked not eligible, and it blocks nothing.
 */
export function PreviousEmploymentDialog({ applicationId, flag, open, onOpenChange }: { applicationId: number; flag: FlagSummary; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [details, setDetails] = useState<FlagDetails>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    if (!open || !flag.canSeeDetails) return;
    let current = true;
    readPreviousEmployment(applicationId).then((result) => { if (current) { setDetails(result.details); setError(result.error); } });
    return () => { current = false; };
  }, [open, applicationId, flag.canSeeDetails]);
  const blocked = !flag.canSeeDetails ? "Seeing how the employment ended needs access to Employee Information." : error;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-32px)] overflow-y-auto sm:max-w-[580px]">
        <DialogHeader>
          <DialogTitle>Previous employment</DialogTitle>
          <DialogDescription>{flag.name} · confirmed as the same person</DialogDescription>
        </DialogHeader>
        {details && notEligible(details) && (
          <div role="alert" className="flex gap-[10px] border border-red-200 bg-red-50 px-[14px] py-[12px] text-[13px] text-red-800">
            <TriangleAlert aria-hidden className="mt-[2px] size-4 shrink-0" />
            <div className="flex flex-col gap-[3px]"><p className="font-semibold">Not eligible for rehire</p><p>HR marked this person as not eligible when they left. You can still continue the application, this is a warning only.</p></div>
          </div>
        )}
        {blocked && <p role="status" className="border border-[#ebebeb] bg-[#fafafa] px-[14px] py-[12px] text-sm text-zinc-600">{blocked}</p>}
        {details && (
          <>
            <div className="flex flex-col gap-[8px] border border-[#ebebeb] bg-white px-[16px] py-[14px]">
              <div className={ROW}><span className="flex-1 text-zinc-500">Position</span><span className="font-medium text-zinc-900">{details.position} · {details.branch}</span></div>
              <div className={ROW}><span className="flex-1 text-zinc-500">Employed</span><span className="font-medium text-zinc-900">{period(details)}</span></div>
              <div className={ROW}><span className="flex-1 text-zinc-500">Status</span><span className="font-medium text-zinc-900">{details.status}</span></div>
              <div className={ROW}><span className="flex-1 text-zinc-500">Rehire eligibility</span>
                <span className={notEligible(details) ? "font-medium text-red-700" : "font-medium text-zinc-900"}>{details.rehireEligible === null ? "Not recorded" : details.rehireEligible ? "Eligible" : "Not eligible"}</span></div>
            </div>
            {details.rehireRemark && (
              <div className="flex flex-col gap-[4px] border border-[#ebebeb] bg-[#fafafa] px-[14px] py-[12px]"><p className="text-xs text-zinc-500">HR remark</p><p className="text-sm text-zinc-900">{details.rehireRemark}</p></div>
            )}
          </>
        )}
        <p className="flex items-center gap-[6px] text-xs text-zinc-500"><Lock aria-hidden className="size-3" /> The reason for leaving is never shown here.</p>
        <DialogFooter className="items-center sm:justify-between">
          <p className="text-xs text-zinc-500">If hired, a new employee record is linked to the old one</p>
          <div className="flex gap-[8px]">
            <Button type="button" variant="outline" className="shadow-none" onClick={() => onOpenChange(false)}>Close</Button>
            {details && <Button asChild className="shadow-none"><Link href={`/employee-information/${details.employeeId}`}>View former record</Link></Button>}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
