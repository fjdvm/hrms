"use client";

import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useTrackedTransition } from "@/hooks/use-loading-bar";
import { forfeitOffer } from "@/app/(hrms)/offers/actions";
import { FORFEIT_REASON, REMARK_LIMIT, plural } from "@/lib/offer-deadline";
import { formatOfferDate, formatShortDate } from "@/lib/offer-view";

type Props = {
  offerId: number; applicantName: string; role: string; startDate: string;
  submitted: number; total: number; dueDate: string | null; daysOverdue: number; extensionUsed: boolean;
};

/** Forfeit is HR's decision, never automatic: the dialog shows the facts, then the Application is Rejected with the fixed reason and the applicant is emailed. */
export function ForfeitOffer({ offerId, applicantName, role, startDate, submitted, total, dueDate, daysOverdue, extensionUsed }: Props) {
  const first = applicantName.trim().split(/\s+/)[0] || applicantName;
  const [open, setOpen] = useState(false);
  const [remark, setRemark] = useState("");
  const [error, setError] = useState<string>();
  const [pending, start] = useTrackedTransition();
  const submit = () => {
    setError(undefined);
    start(async () => {
      const result = await forfeitOffer(offerId, remark);
      if (result.error) setError(result.error);
      else setOpen(false);
    });
  };
  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (next) setError(undefined); }}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="h-auto rounded-lg border-red-200 px-[16px] py-[9px] text-red-600 shadow-none hover:text-red-700">Forfeit offer</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Forfeit this offer?</DialogTitle>
          <DialogDescription>{applicantName} · {role} · start {formatShortDate(startDate)}</DialogDescription>
        </DialogHeader>
        <div role="note" className="flex items-start gap-[10px] rounded-lg border border-red-200 bg-red-50 px-[14px] py-[12px] text-[13px] text-red-800">
          <AlertTriangle aria-hidden className="mt-px size-4 shrink-0" />
          <div className="flex flex-col gap-[3px]">
            <span className="font-semibold">This ends the offer</span>
            <span>The application becomes Rejected with the reason below. {first} can’t apply to this job posting again, and is emailed that the offer has ended.</span>
          </div>
        </div>
        <dl className="flex flex-col gap-[8px] rounded-lg border border-border bg-zinc-50 px-[14px] py-[12px] text-[13px]">
          <div className="flex gap-[12px]"><dt className="flex-1 text-zinc-500">Documents submitted</dt><dd className="font-medium text-zinc-900">{submitted} of {total}</dd></div>
          <div className="flex gap-[12px]"><dt className="flex-1 text-zinc-500">Deadline</dt>
            <dd className="font-medium text-amber-700">{dueDate ? formatOfferDate(dueDate) : "None set"}{daysOverdue > 0 && ` · ${plural(daysOverdue, "day")} overdue`}</dd></div>
          <div className="flex gap-[12px]"><dt className="flex-1 text-zinc-500">Extension used</dt><dd className="font-medium text-zinc-900">{extensionUsed ? "Yes" : "No"}</dd></div>
        </dl>
        <div className="flex flex-col gap-[6px]">
          <span className="text-[13px] font-medium text-zinc-800">Reason</span>
          <div className="rounded-lg border border-zinc-200 bg-zinc-100 px-[12px] py-[9px] text-sm text-zinc-500">{FORFEIT_REASON}</div>
        </div>
        <div className="flex flex-col gap-[6px]">
          <label htmlFor="forfeit-remark" className="text-[13px] font-medium text-zinc-800">Remark <span className="font-normal text-zinc-500">(optional)</span></label>
          <Textarea id="forfeit-remark" value={remark} maxLength={REMARK_LIMIT} onChange={(event) => setRemark(event.target.value)} className="min-h-[64px] rounded-lg shadow-none" />
          <p className="text-xs text-zinc-500">Kept in the offer history for HR. It is not sent to {first}.</p>
        </div>
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        <DialogFooter>
          <span className="mr-auto self-center text-xs text-zinc-500">HR confirms the forfeit</span>
          <Button type="button" variant="outline" onClick={() => setOpen(false)} className="shadow-none">Cancel</Button>
          <Button type="button" disabled={pending} onClick={submit} className="bg-red-600 shadow-none hover:bg-red-700">{pending ? "Forfeiting…" : "Forfeit offer"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
