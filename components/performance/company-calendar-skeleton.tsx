import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { PAGE, PageHeader } from "@/components/hiring/parts";
import { FILTER_BAR, FILTER_CHIPS, FILTER_ROW } from "./filter-bar";

export const CALENDAR_TITLE = "Company calendar";
export const CALENDAR_SUBTITLE = "Non-working dates · holidays and closures are not counted as absences";

/** The "Add date" button while the calendar loads, so the header does not shift. */
export const AddDateSkeleton = () => <Skeleton className="h-[38px] w-[110px] rounded-lg max-sm:w-full max-sm:basis-full" />;

/** The summary, tabs and table while their data loads: the Suspense fallback under the static header. */
export function CompanyCalendarBodySkeleton() {
  return (
    <>
      <Card className="flex flex-wrap items-center gap-lg rounded-xl p-[20px] shadow-none">
        <div className="flex w-[300px] max-w-full flex-col gap-[10px] max-sm:w-full"><Skeleton className="h-4 w-40" /><Skeleton className="h-8 w-24" /></div>
        <Skeleton className="h-10 min-w-[240px] flex-1 max-sm:min-w-0" />
      </Card>
      <div className={FILTER_BAR}>
        <div className={FILTER_CHIPS}>{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="my-3 h-[18px] w-[72px] shrink-0 rounded" />)}</div>
        <div className={FILTER_ROW}><Skeleton className="h-[38px] w-full rounded-lg sm:w-[280px]" /></div>
      </div>
      <Card className="flex flex-col gap-[14px] rounded-xl p-[20px] shadow-none max-sm:border-0 max-sm:bg-transparent max-sm:p-0">
        <div className="flex flex-col gap-[14px] max-sm:rounded-xl max-sm:border max-sm:bg-card max-sm:px-[20px] max-sm:py-[14px]">
          <Skeleton className="h-4 w-full max-sm:hidden" />
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="flex items-center gap-md py-[6px] max-sm:gap-sm">
              <div className="flex w-[220px] flex-col gap-[6px] max-sm:flex-1"><Skeleton className="h-4 w-36" /><Skeleton className="h-3 w-44 max-w-full" /></div>
              <Skeleton className="h-4 w-[190px] max-sm:hidden" />
              <Skeleton className="h-4 w-[70px] max-sm:hidden" />
              <Skeleton className="h-4 w-[80px] max-sm:hidden" />
              <Skeleton className="h-4 w-[120px] max-sm:hidden" />
              <Skeleton className="h-[22px] w-20 rounded-full" />
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}

/** The whole Company calendar page while it loads, for loading.tsx. */
export function CompanyCalendarSkeleton() {
  return (
    <div className={PAGE} aria-busy="true" aria-label="Loading company calendar">
      <PageHeader title={CALENDAR_TITLE} subtitle={CALENDAR_SUBTITLE}><AddDateSkeleton /></PageHeader>
      <CompanyCalendarBodySkeleton />
    </div>
  );
}
