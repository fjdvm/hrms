import { Skeleton } from "@/components/ui/skeleton";
import { PAGE } from "@/components/hiring/parts";
import { AttendanceBodySkeleton } from "@/components/attendance/attendance-skeleton";

export default function Loading() {
  return (
    <div className={PAGE} aria-busy="true" aria-label="Loading attendance">
      <div className="flex flex-wrap items-center gap-sm">
        <div className="flex flex-1 flex-col gap-xs"><Skeleton className="h-8 w-40" /><Skeleton className="h-4 w-96 max-w-full" /></div>
        <Skeleton className="h-[40px] w-[168px] rounded-lg" /><Skeleton className="h-[40px] w-[148px] rounded-lg" />
      </div>
      <AttendanceBodySkeleton />
    </div>
  );
}
