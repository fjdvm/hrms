import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { PAGE, InfoNote } from "@/components/hiring/parts";
import { PERFORMANCE_NOTE } from "@/lib/performance-list";
import { FILTER_BAR, FILTER_CHIPS, FILTER_ROW } from "./filter-bar";
import { TAB, TAB_OFF, TAB_ON } from "@/components/ui/status-tabs";
import { PerformanceHeader } from "./performance-header";
import { TopSalesSkeleton } from "./top-sales-skeleton";

/** As many rows as the Figma Loading frames draw, so the loading page and a list of that size are the same height. */
const ROWS = 5;

const TABS = ["All", "Draft", "In review", "Evaluated"];
const COLUMNS: [string, string][] = [["Employee", "w-[250px]"], ["Location", "w-[210px]"], ["Shift", "w-[110px]"], ["Score", "w-[110px]"], ["Attendance import", "w-[170px]"], ["Status", "flex-1"]];

/** The period selector while the periods load: the whole row on a phone, as the real one is. */
export const PeriodSelectorSkeleton = () => <Skeleton className="h-[38px] w-[150px] rounded-lg max-sm:w-full" />;
/** The Import POS sales button while the go-live date loads, as wide as the button. */
export const ImportPosButtonSkeleton = () => <Skeleton className="h-[38px] w-[149px] rounded-lg" />;
export const ImportAttendanceButtonSkeleton = () => <Skeleton className="h-[38px] w-[150px] rounded-lg" />;
const CalendarButtonSkeleton = () => <Skeleton className="h-[38px] w-[160px] rounded-lg" />;
const KpiButtonSkeleton = () => <Skeleton className="h-[38px] w-[98px] rounded-lg" />;

/** The progress card, tabs and table card of the Performance list while its data loads, as in the Figma Loading frames: the Suspense fallback under the static header. */
export function PerformanceListSkeleton() {
  return (
    <>
      <Card className="flex flex-wrap items-center gap-lg rounded-xl p-[20px] shadow-none">
        <div className="flex w-[300px] max-w-full flex-col gap-[6px] max-sm:w-full"><Skeleton className="h-[20px] w-48" /><Skeleton className="h-[28px] w-28" /><Skeleton className="h-[6px] w-full" /></div>
        <Skeleton className="h-10 min-w-[240px] flex-1 max-sm:h-[88px] max-sm:min-w-0 max-sm:basis-full" />
      </Card>
      <TopSalesSkeleton />
      <div className={FILTER_BAR} aria-hidden>
        <div className={FILTER_CHIPS}>
          {TABS.map((name, i) => <span key={name} className={`${TAB} ${i === 0 ? TAB_ON : TAB_OFF}`}>{name}</span>)}
        </div>
        <div className={FILTER_ROW}><Skeleton className="h-[38px] w-full rounded-lg sm:w-[280px]" /></div>
      </div>
      <Card className="flex flex-col gap-[14px] overflow-hidden rounded-xl p-[20px] shadow-none max-sm:gap-[16px] max-sm:overflow-visible max-sm:border-0 max-sm:bg-transparent max-sm:p-0">
        <div className="flex flex-col max-sm:rounded-xl max-sm:border max-sm:bg-card max-sm:px-[19px] max-sm:py-[12px]">
          <div className="flex h-[28px] items-start gap-md border-b border-border-subtle pt-[6px] text-xs font-medium text-muted-foreground max-sm:justify-between" aria-hidden>
            {COLUMNS.map(([name, width], i) => <span key={name} className={`${width} ${i > 1 ? "max-sm:hidden" : ""} ${i === 1 ? "max-sm:w-auto" : ""}`}>{name}</span>)}
          </div>
          {Array.from({ length: ROWS }, (_, i) => (
            <div key={i} className="flex h-[55px] items-center gap-md max-sm:justify-between">
              <div className="flex w-[250px] flex-col gap-[6px] max-sm:w-auto"><Skeleton className="h-4 w-44 max-sm:w-[100px]" /><Skeleton className="h-3 w-24" /></div>
              <div className="flex w-[210px] flex-col gap-[6px] max-sm:w-[80px] max-sm:items-end"><Skeleton className="h-4 w-40 max-sm:w-[52px]" /><Skeleton className="h-3 w-24 max-sm:w-[80px]" /></div>
              <Skeleton className="h-4 w-[80px] max-sm:hidden" />
              <Skeleton className="h-4 w-[60px] max-sm:hidden" />
              <Skeleton className="h-4 w-[100px] max-sm:hidden" />
              <Skeleton className="h-[22px] w-20 rounded-full max-sm:hidden" />
            </div>
          ))}
        </div>
        <InfoNote>{PERFORMANCE_NOTE}</InfoNote>
      </Card>
    </>
  );
}

/** The whole page while it loads, for loading.tsx: the same header and list skeleton the page renders. */
export function PerformanceSkeleton() {
  return (
    <div className={PAGE} aria-busy="true" aria-label="Loading performance">
      <PerformanceHeader>
        <PeriodSelectorSkeleton />
        <ImportPosButtonSkeleton />
        <ImportAttendanceButtonSkeleton />
        <CalendarButtonSkeleton />
        <KpiButtonSkeleton />
      </PerformanceHeader>
      <PerformanceListSkeleton />
    </div>
  );
}
