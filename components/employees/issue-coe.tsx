"use client";

import { useState } from "react";
import { Mail, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useTrackedTransition } from "@/hooks/use-loading-bar";
import { issueCertificate } from "@/app/(hrms)/employee-information/[id]/coe-actions";
import { COE_LINK_DAYS, coeProblem, type CoeContent } from "@/lib/coe-terms";
import type { CoeDialog } from "@/lib/employee-coe";
import { formatOfferDate } from "@/lib/offer-view";

const peso = (amount: number) => `₱${amount.toLocaleString("en-US")}`;
const ROW = "flex gap-[12px] text-[13px]";

/** HR issues a certificate of employment: what to include, the personal email it goes to (read only), and how it is delivered. */
export function IssueCoe({ employeeId, facts, label = "Issue certificate", variant = "outline" }: { employeeId: number; facts: CoeDialog; label?: string; variant?: "outline" | "default" }) {
  const first = facts.name.trim().split(/\s+/)[0] || facts.name;
  const [open, setOpen] = useState(false);
  const [content, setContent] = useState<CoeContent>("without");
  const [error, setError] = useState<string>();
  const [busy, startIssue] = useTrackedTransition();
  const canSeePay = facts.monthlyPay !== undefined;
  const blocked = coeProblem({ ...facts, monthlyPay: facts.monthlyPay ?? 0 }, content, canSeePay);
  const submit = () => startIssue(async () => {
    const result = await issueCertificate(employeeId, content);
    if (result.error) return setError(result.error);
    setOpen(false);
  });
  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (next) { setContent("without"); setError(undefined); } }}>
      <DialogTrigger asChild>
        <Button type="button" variant={variant} className="h-auto px-[14px] py-[9px] shadow-none">{label}</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-32px)] overflow-y-auto sm:max-w-[580px]">
        <DialogHeader>
          <DialogTitle>Issue certificate of employment</DialogTitle>
          <DialogDescription>{facts.name} · {facts.position} · {facts.status}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-[8px] border border-[#ebebeb] bg-[#fafafa] px-[14px] py-[12px]">
          <div className={ROW}><span className="flex-1 text-zinc-500">Employment period</span><span className="font-medium text-zinc-900">{formatOfferDate(facts.startDate)} – {facts.endDate ? formatOfferDate(facts.endDate) : "present"}</span></div>
          <div className={ROW}><span className="flex-1 text-zinc-500">Position</span><span className="font-medium text-zinc-900">{facts.position}</span></div>
          {facts.status === "Resigned" && (
            <div className={ROW}><span className="flex-1 text-zinc-500">Resignation letter</span>
              <span className={facts.hasLetter ? "font-medium text-green-800" : "font-medium text-red-700"}>{facts.hasLetter ? "On record" : "Not on record"}</span></div>
          )}
        </div>
        <fieldset className="flex flex-col gap-[10px]">
          <legend className="text-[13px] font-medium text-zinc-800">What to include<span className="text-destructive"> *</span></legend>
          {(["without", "with"] as const).map((value) => {
            const disabled = value === "with" && !canSeePay;
            return (
              <label key={value} className={`flex items-start gap-[10px] ${disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}>
                <input type="radio" name="coe-content" checked={content === value} disabled={disabled} onChange={() => setContent(value)} className="mt-[3px] size-4 accent-[#5b2a86]" />
                <span className="flex flex-col gap-px">
                  <span className="text-sm font-medium text-zinc-900">{value === "without" ? "Without compensation" : "With compensation"}</span>
                  <span className="text-xs text-zinc-500">{value === "without" ? "Position and dates of employment only." : canSeePay ? `Adds the monthly pay of ${peso(facts.monthlyPay as number)}.` : "Needs permission to view pay."}</span>
                </span>
              </label>
            );
          })}
        </fieldset>
        <div className="flex flex-col gap-[6px]">
          <label htmlFor="coe-send-to" className="text-[13px] font-medium text-zinc-800">Send to</label>
          <input id="coe-send-to" readOnly value={facts.email ?? "No personal email on record"} className="w-full border border-zinc-200 bg-zinc-100 px-[12px] py-[9px] text-sm text-zinc-500 outline-none" />
          <p className="text-xs text-zinc-500">The personal email on record. Staff can’t change it here.</p>
        </div>
        <div className="flex gap-[10px] border border-blue-200 bg-blue-50 px-[14px] py-[12px] text-[13px] text-blue-800">
          <Mail aria-hidden className="mt-[2px] size-4 shrink-0" />
          <div className="flex flex-col gap-[3px]">
            <p className="font-semibold">How {first} receives it</p>
            <p>A secure link that expires after {COE_LINK_DAYS} days. The PDF is kept on the record, and you can resend it from there. Issuing again creates a new certificate.</p>
          </div>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter className="items-center sm:justify-between">
          <p className={`text-xs ${blocked ? "text-red-700" : "text-zinc-500"}`}>{blocked ?? "Resigned employees need a resignation letter on record"}</p>
          <div className="flex gap-[8px]">
            <Button type="button" variant="outline" className="shadow-none" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="button" disabled={busy || blocked !== null} onClick={submit} className="shadow-none"><Send aria-hidden className="size-[15px]" />{busy ? "Issuing…" : "Issue and email"}</Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
