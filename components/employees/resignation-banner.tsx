import { Clock } from "lucide-react";
import type { ResignationSummary } from "@/lib/resignation-terms";
import { bannerActions, bannerBody, bannerTitle } from "@/lib/resignation-view";
import { CancelResignation } from "./cancel-resignation";
import { ChangeLastDay } from "./change-last-day";

type Props = { employeeId: number; name: string; status: string; resignation: ResignationSummary; today: string; canEdit: boolean };

/** The banner under the header while a resignation is active: the true state, and the two actions that are still open on this Manila date. */
export function ResignationBanner({ employeeId, name, status, resignation, today, canEdit }: Props) {
  const first = name.trim().split(/\s+/)[0] || name;
  const actions = bannerActions(resignation, today);
  return (
    <section aria-label="Resignation" className="flex flex-col gap-[12px] rounded-xl border border-amber-200 bg-amber-50 px-[16px] py-[14px] sm:flex-row sm:items-center sm:gap-[16px]">
      <Clock aria-hidden className="size-5 shrink-0 text-amber-800" />
      <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
        <div className="flex flex-wrap items-center gap-[8px]">
          <p className="text-sm font-semibold text-amber-900">{bannerTitle(resignation.lastWorkingDay)}</p>
          {resignation.accessCutoff === "Scheduled" && <span className="rounded-full bg-amber-50 px-[8px] py-[2px] text-[11px] font-medium text-amber-900 ring-1 ring-amber-200">Access scheduled</span>}
        </div>
        <p className="text-[13px] text-amber-900">{bannerBody(resignation, first, today)}</p>
      </div>
      {canEdit && (
        <div className="flex flex-wrap gap-[8px]">
          {actions.changeLastDay && <ChangeLastDay employeeId={employeeId} name={name} receivedOn={resignation.receivedOn} lastWorkingDay={resignation.lastWorkingDay} />}
          {actions.cancel && <CancelResignation employeeId={employeeId} name={name} status={status} receivedOn={resignation.receivedOn} lastWorkingDay={resignation.lastWorkingDay} />}
        </div>
      )}
    </section>
  );
}
