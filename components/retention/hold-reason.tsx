"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { HOLD_REASONS, OTHER_REASON, REASON_MAX } from "@/lib/retention/holds-terms";

const LABEL = "text-[13px] font-medium text-zinc-800";

/** The hold's Reason: a dropdown of the usual ones, and "Other" for HR to type their own (up to the usual length, checked on save). Reports the final text. */
export function HoldReason({ onChange }: { onChange: (reason: string) => void }) {
  const [choice, setChoice] = useState("");
  const [other, setOther] = useState("");
  return (
    <div className="flex flex-col gap-[6px]">
      <label htmlFor="hold-reason" className={LABEL}>Reason <span className="text-destructive">*</span></label>
      <select
        id="hold-reason"
        value={choice}
        onChange={(event) => { setChoice(event.target.value); onChange(event.target.value === OTHER_REASON ? other : event.target.value); }}
        className="h-10 w-full border border-zinc-200 bg-white px-[12px] text-sm text-zinc-900 shadow-none"
      >
        <option value="" disabled>Choose a reason</option>
        {HOLD_REASONS.map((reason) => <option key={reason} value={reason}>{reason}</option>)}
        <option value={OTHER_REASON}>{OTHER_REASON}</option>
      </select>
      {choice === OTHER_REASON && (
        <Input aria-label="Other reason" value={other} maxLength={REASON_MAX} placeholder="Type the reason" onChange={(event) => { setOther(event.target.value); onChange(event.target.value); }} className="shadow-none" />
      )}
      <p className="text-xs text-zinc-500">Visible to HR only. Never shown to the employee or in any certificate.</p>
    </div>
  );
}
