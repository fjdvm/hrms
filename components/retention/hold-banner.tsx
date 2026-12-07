"use client";

import { useState } from "react";
import { Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTrackedTransition } from "@/hooks/use-loading-bar";
import { liftRetentionHold } from "@/app/(hrms)/retention-actions";
import type { HoldKind, HoldSummary } from "@/lib/retention/holds-terms";
import { holdDay } from "./hold-view";

/** Small amber chip next to the Employee's status. */
export function HoldBadge() {
  return <span className="rounded-full bg-amber-50 px-[8px] py-[2px] text-[11px] font-medium text-amber-900 ring-1 ring-amber-200">Retention hold</span>;
}

/**
 * The banner on a held record. The reason shows here for HR only: this page already needs the Module. Lift hold ends the hold at once; a hold
 * with an end date lifts itself that day.
 */
export function HoldBanner({ kind, subjectId, hold }: { kind: HoldKind; subjectId: string; hold: HoldSummary }) {
  const [busy, startLift] = useTrackedTransition();
  const [error, setError] = useState<string>();
  const lift = () => startLift(async () => { setError((await liftRetentionHold(kind, subjectId)).error); });
  const placed = `Placed by ${hold.placedByName} on ${holdDay(hold.placedOn)}`;
  return (
    <section aria-label="Retention hold" className="flex flex-col gap-[12px] border border-amber-200 bg-amber-50 px-[16px] py-[14px] sm:flex-row sm:items-center sm:gap-[16px]">
      <Clock aria-hidden className="size-5 shrink-0 text-amber-800" />
      <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
        <div className="flex flex-wrap items-center gap-[8px]">
          <p className="text-sm font-semibold text-amber-900">{kind === "employee" ? `Retention hold placed by ${hold.placedByName} on ${holdDay(hold.placedOn)}` : "Retention hold"}</p>
          <span className="rounded-full bg-amber-50 px-[8px] py-[2px] text-[11px] font-medium text-amber-900 ring-1 ring-amber-200">Held from deletion</span>
        </div>
        <p className="text-[13px] text-amber-900">
          {kind === "employee" ? "" : `${placed}. `}Retention jobs skip this {kind === "employee" ? "record" : "application"} until a person lifts the hold.
          {hold.endsOn ? ` It lifts itself after ${holdDay(hold.endsOn)}.` : ""} Reason: {hold.reason} (visible to HR only).
        </p>
        {error && <p role="alert" className="text-xs text-amber-900">{error}</p>}
      </div>
      <div className="flex gap-[8px]">
        {/* The Data request button returns here with "Erase personal data now" in a later ticket. */}
        <Button type="button" variant={kind === "applicant" ? "default" : "outline"} disabled={busy} onClick={lift} className="shadow-none">{busy ? "Lifting…" : "Lift hold"}</Button>
      </div>
    </section>
  );
}
