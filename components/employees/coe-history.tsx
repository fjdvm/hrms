"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useTrackedTransition } from "@/hooks/use-loading-bar";
import { resendCertificate } from "@/app/(hrms)/employee-information/[id]/coe-actions";
import type { CoeSummary } from "@/lib/coe-read";
import { formatOfferDate } from "@/lib/offer-view";

const peso = (amount: number) => `₱${amount.toLocaleString("en-US")}`;
const day = (timestamp: string) => formatOfferDate(new Date(timestamp));

/** The certificates issued for this Employee, newest first, each with Resend. Issue again is the Issue dialog above. */
export function CoeHistory({ employeeId, coes, canResend, now }: { employeeId: number; coes: CoeSummary[]; canResend: boolean; now: string }) {
  const [message, setMessage] = useState<string>();
  const [busy, startResend] = useTrackedTransition();
  if (!coes.length) return null;
  const resend = (id: number) => startResend(async () => { const result = await resendCertificate(employeeId, id); setMessage(result.error ?? "A new link was emailed."); });
  return (
    <section aria-label="Certificates of employment" className="flex flex-col gap-[10px] border border-[#e6e1ee] bg-white px-[20px] py-[18px]">
      <h2 className="text-[15px] font-semibold text-zinc-900">Certificates of employment</h2>
      <ul className="flex flex-col">
        {coes.map((coe) => {
          const live = new Date(coe.lastExpiresAt).getTime() > new Date(now).getTime();
          return (
            <li key={coe.id} className="flex items-center gap-[10px] border-b border-[#efebf4] py-[8px] last:border-b-0">
              <div className="flex min-w-0 flex-1 flex-col gap-px">
                <p className="text-[13px] font-medium text-zinc-900">Issued {day(coe.issuedAt)} · {coe.withCompensation ? "With compensation" : "Without compensation"}</p>
                <p className="text-[11px] text-zinc-500">
                  {coe.snapshot.position}{coe.snapshot.monthlyPay !== undefined ? ` · ${peso(coe.snapshot.monthlyPay)}` : ""} · {coe.links} {coe.links === 1 ? "link" : "links"} sent · latest link {live ? `expires ${day(coe.lastExpiresAt)}` : "expired"}
                </p>
              </div>
              {canResend && <Button type="button" variant="outline" disabled={busy} onClick={() => resend(coe.id)} className="h-auto px-[12px] py-[6px] text-[13px] shadow-none">Resend</Button>}
            </li>
          );
        })}
      </ul>
      {message && <p role="status" className="text-xs text-zinc-600">{message}</p>}
    </section>
  );
}
