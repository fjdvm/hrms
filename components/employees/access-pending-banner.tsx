"use client";

import { useState } from "react";
import { useTrackedTransition } from "@/hooks/use-loading-bar";
import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { retryAccessCutoff } from "@/app/(hrms)/employee-information/[id]/access-cutoff-actions";
import type { PendingCutOff } from "@/lib/access-cutoff-read";
import { pendingBody, pendingTitle } from "@/lib/access-cutoff-view";

/** The banner while the Portal has not confirmed a cut-off. It clears when the Portal confirms; Retry now resends at once (a delivery retry, never a read). */
export function AccessPendingBanner({ employeeId, name, pending, canRetry }: { employeeId: number; name: string; pending: PendingCutOff; canRetry: boolean }) {
  const first = name.trim().split(/\s+/)[0] || name;
  const [busy, startRetry] = useTrackedTransition();
  const [message, setMessage] = useState<string>();
  const retry = () => startRetry(async () => {
    const result = await retryAccessCutoff(employeeId);
    setMessage(result.error ?? (result.confirmed ? undefined : "The Portal still did not confirm. HRMS keeps retrying."));
  });
  return (
    <section aria-label="Access removal" className="flex flex-col gap-[12px] border border-red-200 bg-red-50 px-[16px] py-[14px] sm:flex-row sm:items-center sm:gap-[16px]">
      <TriangleAlert aria-hidden className="size-5 shrink-0 text-red-800" />
      <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
        <div className="flex flex-wrap items-center gap-[8px]">
          <p className="text-sm font-semibold text-red-900">{pendingTitle(pending)}</p>
          <span className="rounded-full bg-red-50 px-[8px] py-[2px] text-[11px] font-medium text-red-900 ring-1 ring-red-200">Needs attention</span>
        </div>
        <p className="text-[13px] text-red-900">{pendingBody(pending, first)}</p>
        {message && <p role="alert" className="text-xs text-red-900">{message}</p>}
      </div>
      {canRetry && <Button type="button" disabled={busy} onClick={retry} className="shadow-none">{busy ? "Retrying…" : "Retry now"}</Button>}
    </section>
  );
}
