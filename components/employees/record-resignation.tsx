"use client";

import { useState } from "react";
import { FileText, Info, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { submitResignation } from "@/app/(hrms)/employee-information/[id]/resignation-actions";
import { REPLACEMENT_ACCEPT, replacementFileProblem } from "@/lib/employee-document-terms";
import { formatShortDate } from "@/lib/offer-view";
import { CANCEL_CUTOFF_DAYS, NOTICE_DAYS, cancelDeadline, defaultLastWorkingDay } from "@/lib/resignation-dates";
import { RESIGNATION_REASONS, RESIGNATION_REMARK_LIMIT, recordProblem, resignationDay, type ResignationReason } from "@/lib/resignation-terms";
import { manilaToday, uploadResignationFile } from "./resignation-upload";

type Props = { employeeId: number; name: string; position: string; status: string };

const LABEL = "text-[13px] font-medium text-zinc-800";
const FIELD = "w-full rounded-lg border border-zinc-200 bg-white px-[12px] py-[9px] text-sm text-zinc-900 outline-none focus:border-[#8b5cf6]";
const Required = () => <span className="text-destructive"> *</span>;

/** HR records a resignation: the letter, the dates, the HR-only reason, rehire eligibility and an optional confirmation email. */
export function RecordResignation({ employeeId, name, position, status }: Props) {
  const first = name.trim().split(/\s+/)[0] || name;
  const [open, setOpen] = useState(false);
  const [today, setToday] = useState("");
  const [file, setFile] = useState<File>();
  const [received, setReceived] = useState("");
  const [lastDay, setLastDay] = useState("");
  const [lastDayEdited, setLastDayEdited] = useState(false);
  const [reason, setReason] = useState<ResignationReason | "">("");
  const [eligible, setEligible] = useState<boolean>();
  const [remark, setRemark] = useState("");
  const [email, setEmail] = useState(true);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const reset = () => {
    const now = manilaToday();
    setToday(now); setFile(undefined); setReceived(now); setLastDay(defaultLastWorkingDay(now)); setLastDayEdited(false);
    setReason(""); setEligible(undefined); setRemark(""); setEmail(true); setError(undefined); setBusy(false);
  };
  const chooseReceived = (value: string) => {
    setReceived(value);
    if (!lastDayEdited && /^\d{4}-\d{2}-\d{2}$/.test(value)) setLastDay(defaultLastWorkingDay(value));
  };
  const chooseFile = (picked: File | undefined) => {
    setFile(picked);
    setError(picked ? replacementFileProblem({ filename: picked.name, contentType: picked.type, size: picked.size }) ?? undefined : undefined);
  };
  const submit = async () => {
    if (!file) return setError("Attach the resignation letter.");
    const input = { letterFileId: "pending", receivedOn: received, lastWorkingDay: lastDay, reason: reason as ResignationReason, rehireEligible: eligible as boolean, rehireRemark: remark, emailEmployee: email };
    const problem = recordProblem(input, { status }, today);
    if (problem) return setError(problem);
    setBusy(true);
    setError(undefined);
    try {
      const letterFileId = await uploadResignationFile(employeeId, "letter", file);
      const result = await submitResignation(employeeId, { ...input, letterFileId });
      if (result.error) throw new Error(result.error);
      setOpen(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The resignation could not be recorded.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (next) reset(); }}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="h-auto rounded-lg border-[#e6e1ee] px-[14px] py-[9px] shadow-none">Record resignation</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-32px)] overflow-y-auto sm:max-w-[620px]">
        <DialogHeader>
          <DialogTitle>Record resignation</DialogTitle>
          <DialogDescription>{name} · {position} · {status}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-[6px]">
          <span className={LABEL}>Resignation letter<Required /></span>
          <label htmlFor="resignation-letter" className="flex cursor-pointer items-center gap-[12px] rounded-lg border border-zinc-200 bg-white px-[12px] py-[10px] focus-within:border-[#8b5cf6]">
            <FileText aria-hidden className="size-[18px] shrink-0 text-zinc-500" />
            <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-zinc-900">{file ? file.name : "Attach the letter"}</span>
            <span className="text-[13px] font-medium text-[#5b2a86]">{file ? "Replace" : "Choose file"}</span>
            <input id="resignation-letter" type="file" accept={REPLACEMENT_ACCEPT} className="sr-only" onChange={(event) => chooseFile(event.target.files?.[0])} />
          </label>
          <p className="text-xs text-zinc-500">Required. PDF, PNG, JPEG or WebP up to 10 MB.</p>
        </div>
        <div className="grid gap-[12px] sm:grid-cols-2">
          <div className="flex flex-col gap-[6px]">
            <label htmlFor="resignation-received" className={LABEL}>Date received<Required /></label>
            <input id="resignation-received" type="date" max={today} value={received} onChange={(event) => chooseReceived(event.target.value)} className={FIELD} />
          </div>
          <div className="flex flex-col gap-[6px]">
            <label htmlFor="resignation-last-day" className={LABEL}>Last working day<Required /></label>
            <input id="resignation-last-day" type="date" min={received || undefined} value={lastDay} onChange={(event) => { setLastDay(event.target.value); setLastDayEdited(true); }} className={FIELD} />
            <p className="text-xs text-zinc-500">{NOTICE_DAYS} days after the date received. You can change it.</p>
          </div>
        </div>
        <div className="flex flex-col gap-[6px]">
          <label htmlFor="resignation-reason" className={LABEL}>Reason<Required /></label>
          <select id="resignation-reason" value={reason} onChange={(event) => setReason(event.target.value as ResignationReason)} className={FIELD}>
            <option value="" disabled>Choose a reason</option>
            {RESIGNATION_REASONS.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
          <p className="flex items-center gap-[6px] text-xs text-zinc-500"><Lock aria-hidden className="size-3" /> Visible to HR only. Never shown to the employee or in a certificate.</p>
        </div>
        <fieldset className="flex flex-col gap-[8px]">
          <legend className={LABEL}>Eligible for rehire?<Required /></legend>
          <div className="flex gap-[24px]">
            {[true, false].map((value) => (
              <label key={String(value)} className="flex cursor-pointer items-center gap-[10px] text-sm font-medium text-zinc-900">
                <input type="radio" name="resignation-rehire" checked={eligible === value} onChange={() => setEligible(value)} className="size-4 accent-[#5b2a86]" />
                {value ? "Yes" : "No"}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex flex-col gap-[6px]">
          <label htmlFor="resignation-remark" className={LABEL}>Remark <span className="font-normal text-zinc-500">(optional)</span></label>
          <Textarea id="resignation-remark" value={remark} maxLength={RESIGNATION_REMARK_LIMIT} onChange={(event) => setRemark(event.target.value)} className="min-h-[64px] rounded-lg shadow-none" />
          <p className="text-xs text-zinc-500">Shown to HR if this person applies again. The reason is not.</p>
        </div>
        <div role="note" className="flex gap-[10px] rounded-lg border border-blue-200 bg-blue-50 px-[14px] py-[12px] text-[13px] text-blue-800">
          <Info aria-hidden className="mt-px size-4 shrink-0" />
          <div className="flex flex-col gap-[3px]">
            <span className="font-semibold">What happens next</span>
            <span>
              {lastDay ? `Status changes to Resigned at the end of ${resignationDay(lastDay)} (Manila time). ` : "Status changes to Resigned at the end of the last working day (Manila time). "}
              {first} can cancel until {lastDay ? formatShortDate(cancelDeadline(lastDay)) : `${CANCEL_CUTOFF_DAYS} days before it`}. You record the cancellation.
            </span>
          </div>
        </div>
        <div className="flex items-center gap-[12px]">
          <div className="flex min-w-0 flex-1 flex-col gap-[2px]">
            <label htmlFor="resignation-email" className="text-sm font-medium text-zinc-900">Email {first} a confirmation</label>
            <span className="text-xs text-zinc-500">Sent to their personal email on file with the last working day only.</span>
          </div>
          <Switch id="resignation-email" checked={email} onCheckedChange={setEmail} />
        </div>
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        <DialogFooter>
          <span className="mr-auto self-center text-xs text-zinc-500">Can be edited until the last working day</span>
          <Button type="button" variant="outline" onClick={() => setOpen(false)} className="shadow-none">Cancel</Button>
          <Button type="button" disabled={busy} onClick={submit} className="shadow-none">{busy ? "Saving…" : "Record resignation"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
