"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState, useSyncExternalStore } from "react";

import {
  beginLoading, getLoadingSnapshot, getServerLoadingSnapshot, navigationArrived, subscribeLoading,
} from "@/lib/loading-bar/store";

/** Work that settles faster than this never shows the bar, so quick saves do not flicker. */
export const SHOW_DELAY_MS = 120;
/** A short gap between one piece of work ending and the next starting (URL commit, then skeleton) keeps one bar. */
export const SETTLE_MS = 150;
export const FINISH_MS = 350;
const TRICKLE_MS = 250;
const START_WIDTH = 0.08;
/** Without measured progress the bar eases toward this and waits there until the work is done. */
const TRICKLE_CEILING = 0.9;

/**
 * `resume` is where the bar was before it started finishing, so work that starts again picks up there.
 * `boot`: the page has just loaded and not hydrated yet; the bar is the server-rendered CSS-only one.
 */
interface Bar { shown: boolean; finishing: boolean; width: number; resume: number; boot?: boolean }
const HIDDEN: Bar = { shown: false, finishing: false, width: 0, resume: 0 };
/** A full page load (arriving from another system, a reload, a new tab) starts with the bar on. */
const BOOT: Bar = { shown: true, finishing: false, width: START_WIDTH, resume: START_WIDTH, boot: true };

/** The thin bar across the top of every page while real work is pending: navigations, saves, fetches. */
export function TopLoadingBar() {
  return (
    <>
      <LoadingBarView />
      <PageLoad />
      <Suspense fallback={null}>
        <NavigationArrival />
      </Suspense>
    </>
  );
}

/** Keeps the bar on from the first paint until the page has loaded (skeletons then keep it on). */
function PageLoad() {
  useEffect(() => {
    const end = beginLoading();
    if (document.readyState === "complete") {
      const done = setTimeout(end, 0);
      return () => { clearTimeout(done); end(); };
    }
    window.addEventListener("load", end, { once: true });
    return () => { window.removeEventListener("load", end); end(); };
  }, []);

  return null;
}

/** How far the CSS-only boot bar has got (null while it is still waiting to show), so the live bar carries on from there. */
function bootWidth(element: HTMLElement | null): number | null {
  if (!element) return null;
  const style = getComputedStyle(element);
  if (!(Number(style.opacity) > 0)) return null;
  // Browsers report the computed transform as a matrix; anything else means it was never painted.
  const width = Number(/^matrix\(([^,]+),/.exec(style.transform)?.[1]);
  return Number.isFinite(width) && width > 0 ? Math.min(width, TRICKLE_CEILING) : null;
}

/** Ends the pending navigation once the new URL is on screen. */
function NavigationArrival() {
  const pathname = usePathname();
  const search = useSearchParams()?.toString();

  useEffect(() => {
    navigationArrived();
  }, [pathname, search]);

  return null;
}

function LoadingBarView() {
  const { pending, progress, immediate } = useSyncExternalStore(subscribeLoading, getLoadingSnapshot, getServerLoadingSnapshot);
  const active = pending > 0;
  const [bar, setBar] = useState<Bar>(BOOT);
  const fill = useRef<HTMLDivElement>(null);

  // Hydrated: the live bar takes over from the CSS-only one at the width it had reached. If the
  // CSS bar had not shown yet, neither does the live one until its usual delay has passed.
  useEffect(() => {
    const width = bootWidth(fill.current);
    setBar(width === null ? HIDDEN : { shown: true, finishing: false, width, resume: width });
  }, []);

  // Show after a short delay; when the work is done, run to the end and fade out.
  useEffect(() => {
    if (active) {
      if (bar.shown && !bar.finishing) return;
      const show = setTimeout(
        () => setBar((b) => {
          const width = b.shown ? b.resume : START_WIDTH;
          return { shown: true, finishing: false, width, resume: width };
        }),
        bar.shown || immediate ? 0 : SHOW_DELAY_MS,
      );
      return () => clearTimeout(show);
    }
    if (!bar.shown) return;
    if (bar.finishing) {
      const hide = setTimeout(() => setBar(HIDDEN), FINISH_MS);
      return () => clearTimeout(hide);
    }
    const finish = setTimeout(() => setBar((b) => ({ ...b, finishing: true, width: 1, resume: b.width })), SETTLE_MS);
    return () => clearTimeout(finish);
  }, [active, immediate, bar.shown, bar.finishing]);

  // Move forward: to the measured progress when there is one, otherwise a slowing trickle.
  useEffect(() => {
    if (!active || !bar.shown || bar.finishing || bar.boot) return;
    if (progress !== null) {
      if (progress <= bar.width) return;
      const step = setTimeout(() => setBar((b) => ({ ...b, width: Math.max(b.width, progress) })), 0);
      return () => clearTimeout(step);
    }
    if (bar.width >= TRICKLE_CEILING - 0.005) return;
    const step = setTimeout(
      () => setBar((b) => ({ ...b, width: b.width + (TRICKLE_CEILING - b.width) * 0.12 })),
      TRICKLE_MS,
    );
    return () => clearTimeout(step);
  }, [active, bar.shown, bar.finishing, bar.boot, bar.width, progress]);

  if (!bar.shown) return null;

  if (bar.boot) {
    // Server-rendered and painted before any script runs: a CSS-only trickle, shown after the same
    // short delay so a page that loads fast never flickers.
    return (
      <div aria-hidden="true" data-state="boot" className="pointer-events-none fixed inset-x-0 top-0 z-[9999] h-[3px]">
        <div
          ref={fill}
          style={{ transform: `scaleX(${START_WIDTH})` }}
          className="h-full origin-left bg-[var(--loading-bar)] opacity-0 shadow-[0_0_8px_var(--loading-bar)] animate-[loading-bar-boot_10s_cubic-bezier(0.1,0.6,0.2,1)_120ms_forwards] motion-reduce:animate-none motion-reduce:opacity-100"
        />
      </div>
    );
  }

  return (
    <div
      role="progressbar"
      aria-label="Loading"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={progress === null ? undefined : Math.round(progress * 100)}
      aria-busy={!bar.finishing}
      data-state={bar.finishing ? "finishing" : "loading"}
      className="pointer-events-none fixed inset-x-0 top-0 z-[9999] h-[3px]"
    >
      <div
        className={`h-full origin-left bg-[var(--loading-bar)] shadow-[0_0_8px_var(--loading-bar)] motion-reduce:[transition:none] ${
          bar.finishing
            ? "opacity-0 [transition:transform_200ms_ease-out,opacity_200ms_ease_150ms]"
            : "opacity-100 [transition:transform_200ms_ease-out]"
        }`}
        style={{ transform: `scaleX(${bar.width})` }}
      />
    </div>
  );
}
