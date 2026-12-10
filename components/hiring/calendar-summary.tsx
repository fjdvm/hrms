import Link from "next/link";
import { cn } from "@/lib/utils";

type Card = { label: string; value: number; detail?: string; tone?: "alert"; href?: string; onClick?: () => void };

function SummaryCard({ label, value, detail, tone, href, onClick }: Card) {
  const body = (
    <>
      <span className="text-[13px] font-medium text-muted-foreground">{label}</span>
      <span className={cn("text-[26px] font-bold leading-[normal]", value === 0 ? "text-zinc-400" : tone === "alert" ? "text-red-600" : "text-zinc-900")}>{value}</span>
      {detail && <span className="truncate text-xs text-muted-foreground">{detail}</span>}
    </>
  );
  const box = cn("flex min-w-0 flex-col gap-[4px] rounded-xl border bg-card px-[16px] py-[14px] text-left", tone === "alert" && value > 0 && "border-red-200 bg-red-50",
    (href || onClick) && "transition-colors hover:border-primary/40");
  if (href) return <Link href={href} className={box}>{body}</Link>;
  if (onClick) return <button type="button" onClick={onClick} className={cn(box, "cursor-pointer")}>{body}</button>;
  return <div className={box}>{body}</div>;
}

/** The figures above the Calendar: what is on today and this week, who still needs a slot, and what needs a person now. */
export function CalendarSummary({ today, thisWeek, toSchedule, needsResult, conflicts, onNeedsResult }: {
  today: number; thisWeek: number; toSchedule: number; needsResult: number; conflicts: number; onNeedsResult: () => void;
}) {
  return (
    <section aria-label="Interview summary" className={cn("grid gap-[12px] sm:grid-cols-2", conflicts > 0 ? "lg:grid-cols-5" : "lg:grid-cols-4")}>
      <SummaryCard label="Today" value={today} detail="Interviews starting today" />
      <SummaryCard label="This week" value={thisWeek} detail="Monday to Sunday, Manila time" />
      <SummaryCard label="To schedule" value={toSchedule} detail="Applicants with no interview booked" href="/interviews" />
      <SummaryCard label="Needs result" value={needsResult} detail="Started, no result yet (in this view)" onClick={onNeedsResult} />
      {conflicts > 0 && <SummaryCard label="Conflicts" value={conflicts} detail="Interviewer booked twice" tone="alert" />}
    </section>
  );
}
