"use client";

import { useState } from "react";
import { File as FileIcon, Info } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useTrackedTransition } from "@/hooks/use-loading-bar";
import { cancelNewFileRequest, requestNewFile } from "@/app/(hrms)/offers/actions";
import { REASON_DETAIL_LIMIT, REPLACEMENT_MESSAGE_LIMIT, REPLACEMENT_REASONS, replacementProblem, type ReplacementReason } from "@/lib/document-replacement";
import { addDays } from "@/lib/offer-deadline";
import type { DocumentType } from "@/lib/offer-documents";
import { formatOfferDate } from "@/lib/offer-view";

type Props = { offerId: number; type: DocumentType; label: string; fileName: string; fromApplication: boolean; applicantName: string; today: string };

/** HR's "Request a new file" for one Submitted document: a reason, a due date, an optional message and an optional email. */
export function RequestNewFile({ offerId, type, label, fileName, fromApplication, applicantName, today }: Props) {
  const first = applicantName.trim().split(/\s+/)[0] || applicantName;
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReplacementReason | "">("");
  const [detail, setDetail] = useState("");
  const [message, setMessage] = useState("");
  const [dueDate, setDueDate] = useState(() => addDays(today, 5));
  const [email, setEmail] = useState(true);
  const [error, setError] = useState<string>();
  const [pending, start] = useTrackedTransition();
  const submit = () => {
    const input = { type, reason: reason as ReplacementReason, reasonDetail: detail, dueDate, message, emailApplicant: email };
    const problem = replacementProblem(input, today);
    if (problem) return setError(problem);
    setError(undefined);
    start(async () => {
      const result = await requestNewFile(offerId, input);
      if (result.error) setError(result.error);
      else setOpen(false);
    });
  };
  const reset = () => { setReason(""); setDetail(""); setMessage(""); setDueDate(addDays(today, 5)); setEmail(true); setError(undefined); };
  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (next) reset(); }}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" aria-label={`Request a new file of ${label}`} className="h-auto rounded-lg px-[10px] py-[5px] text-xs shadow-none">Request new file</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Request a new file</DialogTitle>
          <DialogDescription>{applicantName} · {label} · before hire</DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-[12px] rounded-lg border border-zinc-200 px-[12px] py-[10px]">
          <FileIcon aria-hidden className="size-4 shrink-0 text-zinc-500" />
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-[13px] font-medium text-zinc-900">{fileName}</span>
            <span className="text-xs text-zinc-500">{fromApplication ? "From application" : "Uploaded for the offer"}</span>
          </div>
          <Badge variant="success">Submitted</Badge>
        </div>
        <div className="flex flex-col gap-[6px]">
          <label htmlFor="new-file-reason" className="text-[13px] font-medium text-zinc-800">Reason <span className="text-destructive">*</span></label>
          <Select value={reason} onValueChange={(value) => setReason(value as ReplacementReason)}>
            <SelectTrigger id="new-file-reason" aria-label="Reason" className="h-auto rounded-lg bg-white px-[12px] py-[9px] shadow-none"><SelectValue placeholder="Choose a reason" /></SelectTrigger>
            <SelectContent>{REPLACEMENT_REASONS.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectContent>
          </Select>
          {reason === "other" && (
            <Input aria-label="Other reason" value={detail} maxLength={REASON_DETAIL_LIMIT} onChange={(event) => setDetail(event.target.value)} placeholder="Write the reason" className="rounded-lg shadow-none" />
          )}
        </div>
        <div className="flex flex-col gap-[6px]">
          <label htmlFor="new-file-message" className="text-[13px] font-medium text-zinc-800">Message to {first} <span className="font-normal text-zinc-500">(optional)</span></label>
          <Textarea id="new-file-message" value={message} maxLength={REPLACEMENT_MESSAGE_LIMIT} onChange={(event) => setMessage(event.target.value)} className="min-h-[80px] rounded-lg shadow-none" />
        </div>
        <div className="flex flex-col gap-[6px]">
          <label htmlFor="new-file-due" className="text-[13px] font-medium text-zinc-800">Submit by <span className="text-destructive">*</span></label>
          <input id="new-file-due" type="date" min={today} value={dueDate} onChange={(event) => setDueDate(event.target.value)}
            className="rounded-lg border border-zinc-200 bg-white px-[12px] py-[9px] text-sm text-zinc-900 outline-none focus:border-[#8b5cf6]" />
          <p className="text-xs text-zinc-500">{dueDate ? `Due ${formatOfferDate(dueDate)}. Being late only flags the request.` : "Choose a date."}</p>
        </div>
        <div role="note" className="flex gap-[8px] rounded-lg border border-blue-200 bg-blue-50 px-[14px] py-[12px] text-[13px] text-blue-800">
          <Info aria-hidden className="mt-px size-4 shrink-0" />
          <span>The old file stays on record for staff only. {first} sees this request on My Application and can upload a new file there.</span>
        </div>
        <div className="flex items-center gap-[12px]">
          <div className="flex min-w-0 flex-1 flex-col gap-[2px]">
            <label htmlFor="new-file-email" className="text-sm font-medium text-zinc-900">Email the request to {first}</label>
            <span className="text-xs text-zinc-500">Sent right away.</span>
          </div>
          <Switch id="new-file-email" checked={email} onCheckedChange={setEmail} />
        </div>
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        <DialogFooter>
          <span className="mr-auto self-center text-xs text-zinc-500">Applies to offer and application documents until hired</span>
          <Button type="button" variant="outline" onClick={() => setOpen(false)} className="shadow-none">Cancel</Button>
          <Button type="button" disabled={pending} onClick={submit} className="shadow-none">{pending ? "Sending…" : "Send request"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Cancels an open request; the current file stays. */
export function CancelNewFileRequest({ offerId, requestId, label }: { offerId: number; requestId: number; label: string }) {
  const [error, setError] = useState<string>();
  const [pending, start] = useTrackedTransition();
  return (
    <>
      <Button type="button" variant="ghost" size="sm" disabled={pending} aria-label={`Cancel the request for a new ${label}`} className="h-auto px-[8px] py-[4px] text-xs shadow-none"
        onClick={() => start(async () => { const result = await cancelNewFileRequest(offerId, requestId); setError(result.error); })}>
        {pending ? "Cancelling…" : "Cancel request"}
      </Button>
      {error && <span role="alert" className="text-xs text-destructive">{error}</span>}
    </>
  );
}
