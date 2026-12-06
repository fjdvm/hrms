"use client";

import { useState } from "react";
import { Info, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { requestStartDateProof, submitStartDateChange } from "@/app/(hrms)/employee-information/[id]/start-date-actions";
import { REPLACEMENT_ACCEPT, replacementFileProblem } from "@/lib/employee-document-terms";
import { formatEmployeeDate } from "@/lib/employee-view";
import { putWithProgress } from "@/lib/loading-bar/upload";
import { daysBetween } from "@/lib/offer-deadline";
import { START_DATE_REMARK_LIMIT, moveLabel, shiftedProbationEnd, startDateChangeProblem } from "@/lib/start-date-change";
import { changedTimes } from "@/lib/start-date-view";

type Props = { employeeId: number; name: string; position: string; startDate: string; probationEnd: string | null; changes: number };

const manilaToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
const LABEL = "text-[13px] font-medium text-zinc-800";
const FIELD = "rounded-lg border border-zinc-200 bg-white px-[12px] py-[9px] text-sm text-zinc-900 outline-none focus:border-[#8b5cf6]";

/** HR moves an Onboarding Employee's start date: a new date, a required remark, an optional proof file and an optional email. */
export function ChangeStartDate({ employeeId, name, position, startDate, probationEnd, changes }: Props) {
  const first = name.trim().split(/\s+/)[0] || name;
  const [open, setOpen] = useState(false);
  const [today, setToday] = useState("");
  const [date, setDate] = useState("");
  const [remark, setRemark] = useState("");
  const [file, setFile] = useState<File>();
  const [email, setEmail] = useState(true);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const moved = date ? shiftedProbationEnd(startDate, date, probationEnd) : null;
  const choose = (picked: File | undefined) => {
    setFile(picked);
    setError(picked ? replacementFileProblem({ filename: picked.name, contentType: picked.type, size: picked.size }) ?? undefined : undefined);
  };
  const submit = async () => {
    const problem = startDateChangeProblem({ newStartDate: date, remark, emailApplicant: email }, { startDate, status: "Onboarding" }, today);
    if (problem) return setError(problem);
    setBusy(true);
    setError(undefined);
    try {
      let proofFileId: string | undefined;
      if (file) {
        const requested = await requestStartDateProof(employeeId, { filename: file.name, contentType: file.type, size: file.size });
        if (requested.error || !requested.fileId || !requested.uploadUrl) throw new Error(requested.error ?? "The upload could not start.");
        if (!(await putWithProgress(requested.uploadUrl, file, { contentType: file.type })).ok) throw new Error("The upload did not finish.");
        proofFileId = requested.fileId;
      }
      const result = await submitStartDateChange(employeeId, { newStartDate: date, remark, proofFileId, emailApplicant: email });
      if (result.error) throw new Error(result.error);
      setOpen(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The start date could not be changed.");
    } finally {
      setBusy(false);
    }
  };
  const reset = () => { setToday(manilaToday()); setDate(""); setRemark(""); setFile(undefined); setEmail(true); setError(undefined); setBusy(false); };
  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (next) reset(); }}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="h-auto rounded-lg px-[12px] py-[6px] text-[13px] shadow-none">Change start date</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Change start date</DialogTitle>
          <DialogDescription>{name} · {position} · Onboarding</DialogDescription>
        </DialogHeader>
        <div className="flex gap-[12px] rounded-lg border border-zinc-200 bg-zinc-50 px-[14px] py-[12px]">
          <div className="flex flex-1 flex-col gap-[2px]"><span className="text-xs text-zinc-500">Current start date</span><span className="text-sm font-medium text-zinc-900">{formatEmployeeDate(startDate)}</span></div>
          <div className="flex flex-1 flex-col gap-[2px]"><span className="text-xs text-zinc-500">Probation ends</span><span className="text-sm font-medium text-zinc-900">{probationEnd ? formatEmployeeDate(probationEnd) : "None"}</span></div>
        </div>
        <div className="flex flex-col gap-[6px]">
          <label htmlFor="start-date-new" className={LABEL}>New start date <span className="text-destructive">*</span></label>
          <input id="start-date-new" type="date" min={today} value={date} onChange={(event) => setDate(event.target.value)} className={FIELD} />
          <p className="text-xs text-zinc-500">{[moveLabel(startDate, date), "Only available while Onboarding."].filter(Boolean).join(" ")}</p>
        </div>
        <div className="flex flex-col gap-[6px]">
          <label htmlFor="start-date-remark" className={LABEL}>Remark <span className="text-destructive">*</span></label>
          <Textarea id="start-date-remark" value={remark} maxLength={START_DATE_REMARK_LIMIT} onChange={(event) => setRemark(event.target.value)} className="min-h-[64px] rounded-lg shadow-none" />
          <p className="text-xs text-zinc-500">Required. Saved to the start date history.</p>
        </div>
        <div className="flex flex-col gap-[6px]">
          <span className={LABEL}>Proof <span className="font-normal text-zinc-500">(optional)</span></span>
          <label htmlFor="start-date-proof" className="flex cursor-pointer items-center justify-center gap-[10px] rounded-lg border border-dashed border-zinc-300 bg-white p-[14px] focus-within:border-[#8b5cf6]">
            <Upload aria-hidden className="size-4 text-[#5b2a86]" />
            <span className="min-w-0 truncate text-sm font-medium text-[#5b2a86]">{file ? file.name : "Attach a file"}</span>
            {!file && <span className="text-xs text-zinc-500">PDF, PNG, JPEG or WebP up to 10 MB</span>}
            <input id="start-date-proof" type="file" accept={REPLACEMENT_ACCEPT} className="sr-only" onChange={(event) => choose(event.target.files?.[0])} />
          </label>
          {file && <button type="button" onClick={() => choose(undefined)} className="inline-flex items-center gap-[4px] self-start text-xs text-zinc-500 hover:text-zinc-900"><X aria-hidden className="size-3" /> Remove file</button>}
        </div>
        <div role="note" className="flex gap-[10px] rounded-lg border border-blue-200 bg-blue-50 px-[14px] py-[12px] text-[13px] text-blue-800">
          <Info aria-hidden className="mt-px size-4 shrink-0" />
          <div className="flex flex-col gap-[3px]">
            <span className="font-semibold">What changes</span>
            <span>{moved ? `Probation end moves to ${formatEmployeeDate(moved)} (the same ${Math.abs(daysBetween(startDate, date))} days). ` : probationEnd ? "Probation end moves by the same number of days. " : ""}The nightly activation and the Performance roster follow the new date. The account request keeps its date.</span>
          </div>
        </div>
        <div className="flex items-center gap-[12px]">
          <div className="flex min-w-0 flex-1 flex-col gap-[2px]">
            <label htmlFor="start-date-email" className="text-sm font-medium text-zinc-900">Email {first} the new date</label>
            <span className="text-xs text-zinc-500">Sent right away. It shows on My Application.</span>
          </div>
          <Switch id="start-date-email" checked={email} onCheckedChange={setEmail} />
        </div>
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        <DialogFooter>
          <span className="mr-auto self-center text-xs text-zinc-500">{changedTimes(changes)}</span>
          <Button type="button" variant="outline" onClick={() => setOpen(false)} className="shadow-none">Cancel</Button>
          <Button type="button" disabled={busy} onClick={submit} className="shadow-none">{busy ? "Saving…" : "Change start date"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
