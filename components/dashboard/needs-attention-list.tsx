import { Building2, CalendarPlus, ChevronRight, ClipboardCheck, Clock, FileWarning, MailQuestion, ShieldAlert, Sparkles, UserSearch, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { NeedsAttentionData, NeedsAttentionRow } from "@/lib/dashboard";

const ICON: Record<NeedsAttentionRow["id"], LucideIcon> = {
  review: UserSearch,
  schedule: CalendarPlus,
  results: ClipboardCheck,
  offers: MailQuestion,
  documents: FileWarning,
  access: ShieldAlert,
  "portal-suspended": ShieldAlert,
  "holds-employee": Clock,
  "holds-applicant": Clock,
  "workplace-employees": Building2,
  "workplace-offers": Building2,
  "workplace-postings": Building2,
  "workplace-sales": Building2,
  "ai-budget-warning": Sparkles,
  "ai-budget-paused": Sparkles,
};

/** The Figma's count colours, one per row. */
const COUNT_COLOR: Record<NeedsAttentionRow["id"], string> = {
  review: "text-[#8a5a00]",
  schedule: "text-primary",
  results: "text-[#1d4f91]",
  offers: "text-[#9a3412]",
  documents: "text-[#8a5a00]",
  access: "text-destructive",
  "portal-suspended": "text-[#8a5a00]",
  "holds-employee": "text-[#8a5a00]",
  "holds-applicant": "text-[#8a5a00]",
  "workplace-employees": "text-[#8a5a00]",
  "workplace-offers": "text-[#8a5a00]",
  "workplace-postings": "text-[#8a5a00]",
  "workplace-sales": "text-[#8a5a00]",
  "ai-budget-warning": "text-[#8a5a00]",
  "ai-budget-paused": "text-destructive",
};

export function NeedsAttentionList({ data }: { data: NeedsAttentionData }) {
  return (
    <>
      <p className="mb-sm text-base font-semibold text-foreground">{data.headline}</p>
      <ul className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {data.rows.map((row) => {
          const Icon = ICON[row.id];
          return (
            <li key={row.id}>
              <Link href={row.href} className="flex items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-muted">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[#f5f2f9]">
                  <Icon className="size-[18px] text-primary" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-label-md truncate text-foreground">{row.title}</p>
                  {row.detail && <p className="text-label-sm truncate font-normal text-muted-foreground">{row.detail}</p>}
                </div>
                <p className={`shrink-0 text-base font-bold ${row.muted ? "text-muted-foreground" : COUNT_COLOR[row.id]}`}>{row.count}</p>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
