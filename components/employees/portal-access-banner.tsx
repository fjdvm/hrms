"use client";

import { useState } from "react";
import { useTrackedTransition } from "@/hooks/use-loading-bar";
import { Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { dismissPortalAccessNotice } from "@/app/(hrms)/employee-information/[id]/portal-notice-actions";
import type { ActiveNotice } from "@/lib/portal-access-notice";
import { noticeBody, noticeTitle } from "@/lib/portal-access-notice-view";

/** The banner while the Portal says this Employee's access is suspended. HR can dismiss it until a newer notice arrives; status is never changed here. */
export function PortalAccessBanner({ employeeId, notice, portalUsersUrl }: { employeeId: number; notice: ActiveNotice; portalUsersUrl: string | null }) {
  const [busy, startDismiss] = useTrackedTransition();
  const [message, setMessage] = useState<string>();
  const dismiss = () => startDismiss(async () => { setMessage((await dismissPortalAccessNotice(employeeId)).error); });
  return (
    <section aria-label="Portal access" className="flex flex-col gap-[12px] border border-amber-200 bg-amber-50 px-[16px] py-[14px] sm:flex-row sm:items-center sm:gap-[16px]">
      <Clock aria-hidden className="size-5 shrink-0 text-amber-900" />
      <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
        <div className="flex flex-wrap items-center gap-[8px]">
          <p className="text-sm font-semibold text-amber-900">{noticeTitle(notice)}</p>
          <span className="rounded-full bg-amber-50 px-[8px] py-[2px] text-[11px] font-medium text-amber-900 ring-1 ring-amber-200">Needs attention</span>
        </div>
        <p className="text-[13px] text-amber-900">{noticeBody(notice)}</p>
        {message && <p role="alert" className="text-xs text-amber-900">{message}</p>}
      </div>
      <div className="flex flex-wrap gap-[8px]">
        {portalUsersUrl && <Button asChild variant="outline" className="shadow-none"><a href={portalUsersUrl} target="_blank" rel="noreferrer">Open Portal user</a></Button>}
        <Button type="button" variant="outline" disabled={busy} onClick={dismiss} className="shadow-none">{busy ? "Dismissing…" : "Dismiss until reactivated"}</Button>
      </div>
    </section>
  );
}
