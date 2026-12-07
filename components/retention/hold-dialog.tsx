"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useTrackedTransition } from "@/hooks/use-loading-bar";
import { placeRetentionHold } from "@/app/(hrms)/retention-actions";
import type { EraseOffer, EraseResult } from "@/lib/retention/erase";
import { EraseForm } from "./erase-form";
import { EraseResultView } from "./erase-result";
import { REASON_MAX, REMARK_MAX, holdProblem, type HoldKind } from "@/lib/retention/holds-terms";

const LABEL = "text-[13px] font-medium text-zinc-800";

/**
 * The Data request dialog: hold the record from deletion (#629) or erase its personal data now (#633). Erasing is offered only when the server says it can
 * be (`erase`); otherwise the choice is off with the reason. The hold's reason is HR-only and a hold never blocks normal work on the record.
 */
export function HoldDialog({ kind, subjectId, subtitle, today, erase, primary = false }: { kind: HoldKind; subjectId: string; subtitle: string; today: string; erase: EraseOffer; primary?: boolean }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"hold" | "erase">("hold");
  const [result, setResult] = useState<EraseResult>();
  const [reason, setReason] = useState("");
  const [endsOn, setEndsOn] = useState("");
  const [remark, setRemark] = useState("");
  const [error, setError] = useState<string>();
  const [busy, startPlace] = useTrackedTransition();
  const reset = () => { setMode("hold"); setResult(undefined); setReason(""); setEndsOn(""); setRemark(""); setError(undefined); };
  const submit = () => {
    const checked = holdProblem({ reason, remark, endsOn }, today);
    if ("problem" in checked) return setError(checked.problem);
    setError(undefined);
    startPlace(async () => {
      const result = await placeRetentionHold(kind, subjectId, { reason, remark, endsOn });
      if (result.error) setError(result.error); else setOpen(false);
    });
  };
  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (next) reset(); }}>
      <DialogTrigger asChild>
        <Button type="button" variant={primary ? "default" : "outline"} className="h-auto rounded-lg px-[14px] py-[9px] shadow-none">Data request</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-32px)] overflow-y-auto sm:max-w-[620px]">
        <DialogHeader>
          <DialogTitle>{result ? "Data request completed" : "Data request"}</DialogTitle>
          <DialogDescription>{subtitle}</DialogDescription>
        </DialogHeader>
        {result ? <EraseResultView result={result} onDone={() => setOpen(false)} /> : (
          <div className="flex flex-col gap-[16px]">
            <fieldset className="flex flex-col gap-[8px]">
              <legend className={LABEL}>What do you want to do? <span className="text-destructive">*</span></legend>
              <label className={`flex items-center gap-[8px] text-sm ${erase.ok ? "text-zinc-900" : "text-zinc-400"}`}>
                <input type="radio" name="request" disabled={!erase.ok} checked={mode === "erase"} onChange={() => setMode("erase")} className="size-4 accent-[#5b2a86]" /> Erase personal data now
                {!erase.ok && <span className="text-xs">({erase.hint})</span>}
              </label>
              <label className="flex items-center gap-[8px] text-sm text-zinc-900"><input type="radio" name="request" checked={mode === "hold"} onChange={() => setMode("hold")} className="size-4 accent-[#5b2a86]" /> Hold from deletion</label>
            </fieldset>
            {mode === "erase" && erase.ok ? <EraseForm kind={kind} subjectId={subjectId} note={erase.note} today={today} onDone={setResult} onCancel={() => setOpen(false)} /> : (
          <form onSubmit={(event) => { event.preventDefault(); submit(); }} className="flex flex-col gap-[16px]">
          <div className="flex flex-col gap-[6px]">
            <label htmlFor="hold-reason" className={LABEL}>Reason <span className="text-destructive">*</span></label>
            <Input id="hold-reason" value={reason} maxLength={REASON_MAX} onChange={(event) => setReason(event.target.value)} className="shadow-none" />
            <p className="text-xs text-zinc-500">Visible to HR only. Never shown to the employee or in any certificate.</p>
          </div>
          <div className="flex flex-col gap-[6px]">
            <label htmlFor="hold-until" className={LABEL}>Hold until</label>
            <Input id="hold-until" type="date" min={today} value={endsOn} onChange={(event) => setEndsOn(event.target.value)} className="shadow-none" />
            <p className="text-xs text-zinc-500">No end date, until I lift it.</p>
          </div>
          <div className="flex flex-col gap-[6px]">
            <label htmlFor="hold-remark" className={LABEL}>Remark (optional)</label>
            <Textarea id="hold-remark" value={remark} maxLength={REMARK_MAX} placeholder="Context for whoever lifts the hold" onChange={(event) => setRemark(event.target.value)} className="min-h-[72px] shadow-none" />
          </div>
          <p className="border border-zinc-200 bg-zinc-50 px-[14px] py-[12px] text-[13px] text-zinc-600">The retention jobs skip this record until a person lifts the hold. A hold never blocks normal work on the record.</p>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter className="items-center sm:justify-between">
            <span className="text-xs text-zinc-500">You can lift the hold at any time</span>
            <div className="flex gap-[8px]">
              <Button type="button" variant="outline" className="shadow-none" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={busy} className="shadow-none">{busy ? "Placing…" : "Place hold"}</Button>
            </div>
          </DialogFooter>
          </form>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
