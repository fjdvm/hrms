"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useTrackedTransition } from "@/hooks/use-loading-bar";
import { extendDocumentDeadline } from "@/app/(hrms)/offers/actions";
import { REMARK_LIMIT, addDays, EXTENSION_MAX_DAYS } from "@/lib/offer-deadline";
import { formatOfferDate } from "@/lib/offer-view";

type Props = { offerId: number; applicantName: string; role: string; dueDate: string; today: string };

/** The one extension of an overdue document deadline: a new date up to 7 days after the current one, a required remark and an optional email. */
export function ExtendDeadline({ offerId, applicantName, role, dueDate, today }: Props) {
  const first = applicantName.trim().split(/\s+/)[0] || applicantName;
  const latest = addDays(dueDate, EXTENSION_MAX_DAYS);
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(latest);
  const [remark, setRemark] = useState("");
  const [email, setEmail] = useState(true);
  const [error, setError] = useState<string>();
  const [pending, start] = useTrackedTransition();
  const min = today > addDays(dueDate, 1) ? today : addDays(dueDate, 1);
  const submit = () => {
    if (!date) return setError("Choose the new deadline.");
    if (!remark.trim()) return setError("Write the reason for the extension.");
    setError(undefined);
    start(async () => {
      const result = await extendDocumentDeadline(offerId, date, remark, email);
      if (result.error) setError(result.error);
      else setOpen(false);
    });
  };
  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (next) setError(undefined); }}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="h-auto rounded-lg px-[16px] py-[9px] shadow-none">Extend deadline</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Extend document deadline</DialogTitle>
          <DialogDescription>{applicantName} · {role} · due {formatOfferDate(dueDate).replace(/ \d{4}$/, "")}</DialogDescription>
        </DialogHeader>
        <div role="note" className="flex flex-col gap-[3px] rounded-lg border border-blue-200 bg-blue-50 px-[14px] py-[12px] text-[13px] text-blue-800">
          <span className="font-semibold">One extension only</span>
          <span>Up to {EXTENSION_MAX_DAYS} days from the current deadline. After this, the offer can be forfeited if documents are still missing.</span>
        </div>
        <div className="flex flex-col gap-[6px]">
          <label htmlFor="extend-deadline-date" className="text-[13px] font-medium text-zinc-800">New deadline <span className="text-destructive">*</span></label>
          <input id="extend-deadline-date" type="date" min={min} max={latest} value={date} onChange={(event) => setDate(event.target.value)}
            className="rounded-lg border border-zinc-200 bg-white px-[12px] py-[9px] text-sm text-zinc-900 outline-none focus:border-[#8b5cf6]" />
          <p className="text-xs text-zinc-500">Latest allowed date is {formatOfferDate(latest)} ({EXTENSION_MAX_DAYS} days after {formatOfferDate(dueDate).replace(/ \d{4}$/, "")}).</p>
        </div>
        <div className="flex flex-col gap-[6px]">
          <label htmlFor="extend-deadline-remark" className="text-[13px] font-medium text-zinc-800">Remark <span className="text-destructive">*</span></label>
          <Textarea id="extend-deadline-remark" value={remark} maxLength={REMARK_LIMIT} onChange={(event) => setRemark(event.target.value)} className="min-h-[80px] rounded-lg shadow-none" />
          <p className="text-xs text-zinc-500">Required. Saved to the offer history.</p>
        </div>
        <div className="flex items-center gap-[12px]">
          <div className="flex min-w-0 flex-1 flex-col gap-[2px]">
            <label htmlFor="extend-deadline-email" className="text-sm font-medium text-zinc-900">Email {first} the new deadline</label>
            <span className="text-xs text-zinc-500">The email carries the new date only.</span>
          </div>
          <Switch id="extend-deadline-email" checked={email} onCheckedChange={setEmail} />
        </div>
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        <DialogFooter>
          <span className="mr-auto self-center text-xs text-zinc-500">Extension 1 of 1</span>
          <Button type="button" variant="outline" onClick={() => setOpen(false)} className="shadow-none">Cancel</Button>
          <Button type="button" disabled={pending} onClick={submit} className="shadow-none">{pending ? "Saving…" : "Extend deadline"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
