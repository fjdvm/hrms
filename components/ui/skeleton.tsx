"use client"

import { useLoadingWhileMounted } from "@/hooks/use-loading-bar"
import { cn } from "@/lib/utils"

/** A loading placeholder. While any is on screen the top loading bar stays on: the page is still arriving. */
function Skeleton({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  useLoadingWhileMounted()
  return (
    <div
      className={cn("animate-pulse rounded-md bg-primary/10", className)}
      {...props}
    />
  )
}

export { Skeleton }
