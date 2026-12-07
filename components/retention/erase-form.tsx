"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useTrackedTransition } from "@/hooks/use-loading-bar";
import { eraseRecordNow } from "@/app/(hrms)/retention-actions";
import type { EraseResult } from "@/lib/retention/erase";
import { REQUESTERS, REQUESTER_LABEL, eraseProblem, type Requester } from "@/lib/retention/erase-terms";
import { REMARK_MAX, type HoldKind } from "@/lib/retention/holds-terms";

const LABEL = "text-[13px] font-medium text-zinc-800";

/**
 * The "Erase personal data now" half of the Data request dialog (#633): who asked, when it was received, what is erased and what stays, the
 * identity check (the button stays off until it is ticked) and a remark kept in HRMS only. Erasing cannot be undone.
 */
export function EraseForm({ kind, subjectId, note, today, onDone, onCancel }: {
  kind: HoldKind; subjectId: string; note: string; today: string; onDone: (result: EraseResult) => void; onCancel: () => void;
}) {
  const [requestedBy, setRequestedBy] = useState<Requester>("subject");
  const [receivedOn, setReceivedOn] = useState(today);
  const [confirmed, setConfirmed] = useState(false);
  const [remark, setRemark] = useState("");
  const [error, setError] = useState<string>();
  const [busy, startErase] = useTrackedTransition();
  const submit = () => {
    const input = { requestedBy, receivedOn, confirmed, remark };
    const checked = eraseProblem(input, today);
    if ("problem" in checked) return setError(checked.problem);
    setError(undefined);
    startErase(async () => {
      const answer = await eraseRecordNow(kind, subjectId, input);
      if ("error" in answer) setError(answer.error); else onDone(answer.result);
    });
  };
  return (
    <form onSubmit={(event) => { event.preventDefault(); submit(); }} className="flex flex-col gap-[16px]">
      <div className="flex flex-col gap-[6px]">
        <label htmlFor="erase-from" className={LABEL}>Request received from <span className="text-destructive">*</span></label>
        <select id="erase-from" value={requestedBy} onChange={(event) => setRequestedBy(event.target.value as Requester)} className="h-10 w-full border border-zinc-200 bg-white px-[12px] text-sm text-zinc-900 shadow-none">
          {REQUESTERS.map((value) => <option key={value} value={value}>{REQUESTER_LABEL[value](kind)}</option>)}
        </select>
      </div>
      <div className="flex flex-col gap-[6px]">
        <label htmlFor="erase-date" className={LABEL}>Date received <span className="text-destructive">*</span></label>
        <Input id="erase-date" type="date" max={today} value={receivedOn} onChange={(event) => setReceivedOn(event.target.value)} className="shadow-none" />
      </div>
      <p className="bg-[#f7f5fa] p-[12px] text-[13px] text-[#5a5368]">{note}</p>
      <label className="flex items-center gap-[10px] text-sm text-zinc-900">
        <Checkbox checked={confirmed} onCheckedChange={(value) => setConfirmed(value === true)} aria-label="I verified who is asking" />
        I verified who is asking and that they are the person concerned
      </label>
      <div className="flex flex-col gap-[6px]">
        <label htmlFor="erase-remark" className={LABEL}>Remark (optional)</label>
        <Textarea id="erase-remark" value={remark} maxLength={REMARK_MAX} placeholder="How the identity was verified" onChange={(event) => setRemark(event.target.value)} className="min-h-[64px] shadow-none" />
        <p className="text-xs text-zinc-500">Kept in HRMS for HR only, never in the audit log. Never include personal details.</p>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="-mx-md -mb-md mt-2 flex items-center gap-[8px] border-t border-[#ebebeb] bg-[#fafafa] px-md py-[14px] sm:-mx-lg sm:-mb-lg sm:px-lg">
        <span className="flex-1 text-xs text-zinc-500">This cannot be undone</span>
        <Button type="button" variant="outline" className="shadow-none" onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="destructive" disabled={busy || !confirmed} className="shadow-none">{busy ? "Erasing…" : "Erase now"}</Button>
      </div>
    </form>
  );
}
