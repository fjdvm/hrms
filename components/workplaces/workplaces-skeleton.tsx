import { Skeleton } from "@/components/ui/skeleton";

/** Sized like the status line and the table panel, so nothing shifts when the list arrives. Used by loading.tsx and the page's Suspense fallback. */
export function WorkplacesBodySkeleton() {
  return (
    <div className="flex flex-col gap-[20px]" aria-busy="true" aria-label="Loading workplaces">
      <Skeleton className="h-[20px] w-72 max-w-full" />
      <Skeleton className="h-[320px] w-full rounded-xl" />
    </div>
  );
}
