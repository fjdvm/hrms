"use client";

import { useState } from "react";
import { User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTrackedTransition } from "@/hooks/use-loading-bar";
import { dismissPreviousEmployee } from "@/app/(hrms)/applicants/[id]/previous-employee-actions";
import type { FlagSummary } from "@/lib/previous-employee-terms";
import { PreviousEmploymentDialog } from "./previous-employment-dialog";
import { employedPeriod, ReviewMatchDialog } from "./review-match-dialog";

/**
 * The banner at Screening for a live flag. Open: "Needs review" with Review match and Not the same person. Confirmed: the match with a button to its
 * details. It names the match and the dates; it never says how the employment ended.
 */
export function PreviousEmployeeBanner({ applicationId, applicantName, jobTitle, flag }: { applicationId: number; applicantName: string; jobTitle: string; flag: FlagSummary }) {
  const [reviewing, setReviewing] = useState(false);
  const [viewing, setViewing] = useState(false);
  const [error, setError] = useState<string>();
  const [busy, startDismiss] = useTrackedTransition();
  const open = flag.state === "open";
  const dismiss = () => startDismiss(async () => { const result = await dismissPreviousEmployee(applicationId, flag.id); if (result.error) setError(result.error); });
  return (
    <section aria-label="Possible previous employee" className="flex flex-col gap-[12px] border border-amber-200 bg-amber-50 px-[16px] py-[12px] sm:flex-row sm:items-center sm:gap-[16px]">
      <User aria-hidden className="size-5 shrink-0 text-amber-800" />
      <div className="flex min-w-0 flex-1 flex-col gap-[2px]">
        <div className="flex flex-wrap items-center gap-[8px]">
          <p className="text-[13px] font-semibold text-amber-900">{open ? "Possible previous employee" : "Previous employee"}</p>
          <span className="text-[11px] font-medium text-amber-900">{open ? "Needs review" : "Confirmed"}</span>
        </div>
        <p className="text-[13px] text-amber-900">
          {flag.source === "manual" ? "HR linked a former employee" : "The name matches a former employee"}: {flag.name} · {flag.position} · {employedPeriod(flag)}.{flag.sameMobile ? " The mobile number is also the same." : ""}
        </p>
        {error && <p role="alert" className="text-xs text-red-800">{error}</p>}
      </div>
      <div className="flex flex-wrap gap-[8px]">
        {open ? (
          <>
            <Button type="button" disabled={busy} onClick={() => setReviewing(true)} className="h-auto px-[14px] py-[8px] shadow-none">Review match</Button>
            <Button type="button" variant="outline" disabled={busy} onClick={dismiss} className="h-auto bg-white px-[14px] py-[8px] shadow-none">Not the same person</Button>
          </>
        ) : (
          <Button type="button" variant="outline" onClick={() => setViewing(true)} className="h-auto bg-white px-[14px] py-[8px] shadow-none">View details</Button>
        )}
      </div>
      {open && <ReviewMatchDialog applicationId={applicationId} applicantName={applicantName} jobTitle={jobTitle} flag={flag} open={reviewing} onOpenChange={setReviewing} />}
      {!open && <PreviousEmploymentDialog applicationId={applicationId} flag={flag} open={viewing} onOpenChange={setViewing} />}
    </section>
  );
}
