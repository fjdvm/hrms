import type { FlagState } from "@/lib/previous-employee-terms";
import { badgeLabel } from "@/lib/previous-employee-terms";

/** The pill beside an Applicant's name. It says a former employee may be this person; it never says how the employment ended. */
export function PreviousEmployeeBadge({ state }: { state: FlagState }) {
  return <span className="shrink-0 rounded-full bg-amber-100 px-[8px] py-[2px] text-[10px] font-medium text-amber-900 ring-1 ring-amber-200">{badgeLabel(state)}</span>;
}
