"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { availableFromError, expectedSalaryError, todayInput } from "@/lib/applicant-input-rules";
import { saveApplicantTerms, type TermsState } from "@/app/(hrms)/applicants/[id]/actions";

const INPUT = "h-9 min-w-0 flex-1 rounded-lg border border-zinc-200 bg-white px-[10px] text-sm text-zinc-900 outline-none focus:border-[#8b5cf6] aria-[invalid=true]:border-destructive";

/** HR enters what the Applicant said at the Interview: Expected salary and Available from. Either can be filled alone; each is checked as it is typed. */
export function ApplicantTermsForm({ applicationId, expectedSalary, availableFrom }: { applicationId: number; expectedSalary: string; availableFrom: string }) {
  const [state, submit, pending] = useActionState(saveApplicantTerms.bind(null, applicationId), {} as TermsState);
  return (
    <form action={submit} key={state.saved ?? 0} className="flex flex-col gap-[8px] border-t border-zinc-200 pt-[12px]" onChange={(event) => {
      const form = event.currentTarget;
      const salary = form.elements.namedItem("expectedSalary") as HTMLInputElement;
      const from = form.elements.namedItem("availableFrom") as HTMLInputElement;
      salary.setCustomValidity(salary.value ? expectedSalaryError(salary.value) : "");
      from.setCustomValidity(from.value ? availableFromError(from.value) : "");
      salary.setAttribute("aria-invalid", String(Boolean(salary.validationMessage)));
      from.setAttribute("aria-invalid", String(Boolean(from.validationMessage)));
      salary.reportValidity();
    }}>
      <p className="text-[13px] font-medium text-zinc-800">Record from the Interview</p>
      <div className="flex flex-col gap-[8px] sm:flex-row">
        <label className="flex min-w-0 flex-1 flex-col gap-[4px] text-xs text-zinc-500">Expected salary (₱ per month)
          <input name="expectedSalary" inputMode="numeric" maxLength={6} defaultValue={expectedSalary} placeholder="e.g. 18000" className={INPUT}
            onInput={(event) => { event.currentTarget.value = event.currentTarget.value.replace(/\D/g, "").slice(0, 6); }} />
        </label>
        <label className="flex min-w-0 flex-1 flex-col gap-[4px] text-xs text-zinc-500">Available from
          <input name="availableFrom" type="date" min={todayInput()} defaultValue={availableFrom} className={INPUT} />
        </label>
      </div>
      {state.error && <p role="alert" className="text-xs text-destructive">{state.error}</p>}
      <Button type="submit" size="sm" disabled={pending} className="self-end">{pending ? "Saving…" : "Save"}</Button>
    </form>
  );
}
