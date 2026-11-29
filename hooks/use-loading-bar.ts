"use client";

import { useEffect, useTransition, type TransitionStartFunction } from "react";

import { beginLoading } from "@/lib/loading-bar/store";

/** Keeps the top loading bar on while `pending` is true. */
export function useReportLoading(pending: boolean) {
  useEffect(() => {
    if (!pending) return;
    return beginLoading();
  }, [pending]);
}

/** Keeps the top loading bar on while the calling component is on screen (skeletons, fallbacks). */
export function useLoadingWhileMounted() {
  useEffect(() => beginLoading(), []);
}

/**
 * `useTransition` that also drives the top loading bar: the bar is on while the transition's work
 * (a Server Action, the refresh after it, a navigation) is pending. Use this instead of React's.
 */
export function useTrackedTransition(): [boolean, TransitionStartFunction] {
  const [pending, startTransition] = useTransition();
  useReportLoading(pending);
  return [pending, startTransition];
}
