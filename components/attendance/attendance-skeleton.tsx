import { Skeleton } from "@/components/ui/skeleton";

/** Sized like the stat cards, the tabs and the table card, so nothing shifts when the data arrives. Used by loading.tsx and the page's Suspense fallback. */
export function AttendanceBodySkeleton() {
  return (
    <div className="flex flex-col gap-[20px]" aria-busy="true" aria-label="Loading attendance">
      <div className="flex flex-wrap gap-[16px]">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-[84px] min-w-[200px] flex-1 rounded-xl" />)}</div>
      <Skeleton className="h-[46px] w-full rounded-xl" />
      <Skeleton className="h-[300px] w-full rounded-xl" />
    </div>
  );
}
