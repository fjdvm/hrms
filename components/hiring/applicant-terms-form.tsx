"use client";

import { useActionState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PesoInput } from "@/components/ui/peso-input";
import { availableFromError, todayInput } from "@/lib/applicant-input-rules";
import { MAX_PESO_AMOUNT } from "@/lib/money-input";
import { saveApplicantTerms, type TermsState } from "@/app/(hrms)/applicants/[id]/actions";

const INPUT = "h-9 min-w-0 flex-1 rounded-lg border border-zinc-200 bg-white px-[10px] text-sm text-zinc-900 outline-none focus:border-[#8b5cf6] aria-[invalid=true]:border-destructive";

/** HR enters what the Applicant said at the Interview: Expected salary and Available from. Either can be filled alone; each is checked as it is typed. */
export function ApplicantTermsForm({ applicationId, expectedSalary, availableFrom, salaryFrom = null, salaryTo = null }: { applicationId: number; expectedSalary: string; availableFrom: string; salaryFrom?: number | null; salaryTo?: number | null }) {
  const [state, submit, pending] = useActionState(saveApplicantTerms.bind(null, applicationId), {} as TermsState);
  const announced = useRef(0);
  useEffect(() => {
    if (state.saved && state.saved !== announced.current) { announced.current = state.saved; toast.success("Interview details saved"); }
  }, [state.saved]);
  return (
    <form action={submit} key={state.saved ?? 0} className="flex flex-col gap-[8px] border-t border-zinc-200 pt-[12px]" onChange={(event) => {
      const form = event.currentTarget;
      const from = form.elements.namedItem("availableFrom") as HTMLInputElement;
      from.setCustomValidity(from.value ? availableFromError(from.value) : "");
      from.setAttribute("aria-invalid", String(Boolean(from.validationMessage)));
      from.reportValidity();
    }}>
      <p className="text-[13px] font-medium text-zinc-800">Record from the Interview</p>
      <div className="flex flex-col gap-[8px] sm:flex-row">
        <div className="flex min-w-0 flex-1 flex-col gap-[4px] text-xs text-zinc-500"><label htmlFor="expectedSalary">Expected salary (₱ per month)</label>
          <PesoInput name="expectedSalary" defaultValue={expectedSalary} placeholder="e.g. 18,000" controlClass={INPUT}
            limits={{ min: salaryFrom ?? 1, max: salaryTo ?? MAX_PESO_AMOUNT, minLabel: salaryFrom ? "the job's Salary from" : undefined, maxLabel: salaryTo ? "the job's Salary to" : undefined }} />
        </div>
        <label className="flex min-w-0 flex-1 flex-col gap-[4px] text-xs text-zinc-500">Available from
          <input name="availableFrom" type="date" min={todayInput()} defaultValue={availableFrom} className={INPUT} />
        </label>
      </div>
      {state.error && <p role="alert" className="text-xs text-destructive">{state.error}</p>}
      <Button type="submit" size="sm" disabled={pending} className="self-end">{pending ? "Saving…" : "Save"}</Button>
    </form>
  );
}
