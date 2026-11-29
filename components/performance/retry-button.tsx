"use client";

import { useTrackedTransition } from "@/hooks/use-loading-bar";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";

/** The error card's "Try again": refetches on a user action, never on a timer. */
export function PerformanceRetry() {
  const router = useRouter();
  const [pending, start] = useTrackedTransition();
  return (
    <Button variant="outline" disabled={pending} onClick={() => start(() => router.refresh())} className="h-auto rounded-lg px-[14px] py-[9px] shadow-none">
      {pending ? "Trying…" : "Try again"}
    </Button>
  );
}
