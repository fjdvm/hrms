"use client";

import { useState } from "react";
import { Info, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { submitCancellation } from "@/app/(hrms)/employee-information/[id]/resignation-actions";
import { REPLACEMENT_ACCEPT, replacementFileProblem } from "@/lib/employee-document-terms";
import { cancelDeadline } from "@/lib/resignation-dates";
import { RESIGNATION_REMARK_LIMIT, cancelProblem, resignationDay } from "@/lib/resignation-terms";
import { lastDayWithDaysLeft } from "@/lib/resignation-view";
import { manilaToday, uploadResignationFile } from "./resignation-upload";

type Props = { employeeId: number; name: string; status: string; receivedOn: string; lastWorkingDay: string };

const LABEL = "text-[13px] font-medium text-zinc-800";

/** HR records an employee's cancellation, up to 10 days before the last working day (Manila date): a required remark and an optional proof. */
export function CancelResignation({ employeeId, name, status, receivedOn, lastWorkingDay }: Props) {
  const first = name.trim().split(/\s+/)[0] || name;
  const [open, setOpen] = useState(false);
  const [today, setToday] = useState(manilaToday());
  const [remark, setRemark] = useState("");
  const [file, setFile] = useState<File>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const reset = () => { setToday(manilaToday()); setRemark(""); setFile(undefined); setError(undefined); setBusy(false); };
  const choose = (picked: File | undefined) => {
    setFile(picked);
    setError(picked ? replacementFileProblem({ filename: picked.name, contentType: picked.type, size: picked.size }) ?? undefined : undefined);
  };
  const submit = async () => {
    const problem = cancelProblem({ remark }, { status: "Active", lastWorkingDay }, manilaToday());
    if (problem) return setError(problem);
    setBusy(true);
    setError(undefined);
    try {
      const proofFileId = file ? await uploadResignationFile(employeeId, "proof", file) : undefined;
      const result = await submitCancellation(employeeId, { remark, proofFileId });
      if (result.error) throw new Error(result.error);
      setOpen(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The resignation could not be cancelled.");
    } finally {
      setBusy(false);
    }
  };
  const row = (label: string, value: string, tone = "text-zinc-900") => (
    <div className="flex gap-[12px]"><span className="flex-1 text-zinc-500">{label}</span><span className={`shrink-0 font-medium ${tone}`}>{value}</span></div>
  );
  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (next) reset(); }}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="h-auto rounded-lg px-[16px] py-[9px] shadow-none">Cancel resignation</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-32px)] overflow-y-auto sm:max-w-[580px]">
        <DialogHeader>
          <DialogTitle>Cancel resignation</DialogTitle>
          <DialogDescription>{name} · last working day {resignationDay(lastWorkingDay)}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-[8px] rounded-lg border border-zinc-200 bg-zinc-50 px-[14px] py-[12px] text-[13px]">
          {row("Resignation received", resignationDay(receivedOn))}
          {row("Last working day", lastDayWithDaysLeft(lastWorkingDay, today))}
          {row("Cancel allowed until", resignationDay(cancelDeadline(lastWorkingDay)), "text-green-800")}
        </div>
        <div className="flex flex-col gap-[6px]">
          <label htmlFor="cancel-resignation-remark" className={LABEL}>Remark <span className="text-destructive">*</span></label>
          <Textarea id="cancel-resignation-remark" value={remark} maxLength={RESIGNATION_REMARK_LIMIT} onChange={(event) => setRemark(event.target.value)} className="min-h-[72px] rounded-lg shadow-none" />
          <p className="text-xs text-zinc-500">Required. Saved with the resignation record.</p>
        </div>
        <div className="flex flex-col gap-[6px]">
          <span className={LABEL}>Proof <span className="font-normal text-zinc-500">(optional)</span></span>
          <label htmlFor="cancel-resignation-proof" className="flex cursor-pointer items-center justify-center gap-[10px] rounded-lg border border-dashed border-zinc-300 bg-white p-[14px] focus-within:border-[#8b5cf6]">
            <Upload aria-hidden className="size-4 text-[#5b2a86]" />
            <span className="min-w-0 truncate text-sm font-medium text-[#5b2a86]">{file ? file.name : "Attach a file"}</span>
            {!file && <span className="text-xs text-zinc-500">Signed note or email screenshot</span>}
            <input id="cancel-resignation-proof" type="file" accept={REPLACEMENT_ACCEPT} className="sr-only" onChange={(event) => choose(event.target.files?.[0])} />
          </label>
          {file && <button type="button" onClick={() => choose(undefined)} className="inline-flex items-center gap-[4px] self-start text-xs text-zinc-500 hover:text-zinc-900"><X aria-hidden className="size-3" /> Remove file</button>}
        </div>
        <div role="note" className="flex gap-[10px] rounded-lg border border-blue-200 bg-blue-50 px-[14px] py-[12px] text-[13px] text-blue-800">
          <Info aria-hidden className="mt-px size-4 shrink-0" />
          <div className="flex flex-col gap-[3px]">
            <span className="font-semibold">What changes</span>
            <span>Any scheduled access removal is withdrawn, status stays {status}, and {first} gets a confirmation email. The record stays in their employment history.</span>
          </div>
        </div>
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        <DialogFooter>
          <span className="mr-auto self-center text-xs text-zinc-500">HR records the cancellation</span>
          <Button type="button" variant="outline" onClick={() => setOpen(false)} className="shadow-none">Keep resignation</Button>
          <Button type="button" disabled={busy} onClick={submit} className="shadow-none">{busy ? "Saving…" : "Cancel resignation"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
