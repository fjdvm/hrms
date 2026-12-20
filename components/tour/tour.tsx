"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { endTour } from "@/app/(hrms)/tour-actions";
import { isNarrow, narrowLayout, placeCallout, spotlight, union, type Rect, type Size } from "@/lib/tour/geometry";
import type { TourOutcome } from "@/lib/tour/seen";
import type { TourStep } from "@/lib/tour/steps";
import { Callout } from "./callout";
import { useSidebarStore } from "./sidebar-control";
import { Spotlight } from "./spotlight";

const FOCUSABLE = "button:not([disabled])";
const SIZE: Size = { width: 260, height: 190 };
const NO_STORE = { get: () => null, subscribe: () => () => {} };
/** The steps whose element lives in the sidebar, which on a phone is a drawer that has to be open to show it. */
const IN_SIDEBAR = new Set(["sidebar", "dashboard", "hiring", "employee", "training", "performance", "profile"]);

/**
 * The tour: dims the page, outlines one real element and shows its callout. Skip tour, Done and Escape each end it and record the current version
 * once; it never moves to another page and never touches the network until it ends. Measuring the element listens to the window size only.
 */
export function Tour({ steps, replay = false, whatsNew = false, onClose }: { steps: TourStep[]; replay?: boolean; whatsNew?: boolean; onClose?: () => void }) {
  const [open, setOpen] = useState(true);
  const [index, setIndex] = useState(0);
  const [viewport, setViewport] = useState<Size>({ width: 1024, height: 768 });
  const [hole, setHole] = useState<Rect | null>(null);
  const [size, setSize] = useState<Size>(SIZE);
  const callout = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);
  const step = steps[index];
  const store = useSidebarStore() ?? NO_STORE;
  const sidebar = useSyncExternalStore(store.subscribe, store.get, () => null);
  const narrow = isNarrow(viewport);
  const openedByTour = useRef(false);

  // Reads the real element and the callout's own size. Runs from a frame callback and the window's resize event, never synchronously in an effect.
  const measure = useCallback(() => {
    const next = { width: window.innerWidth, height: window.innerHeight };
    setViewport(next);
    const targets = [...document.querySelectorAll(`[data-tour="${step.target}"]`)];
    // The sidebar scrolls on a short screen: bring the area into view first, or Training and Performance are measured below the fold and outlined wrong.
    targets[0]?.scrollIntoView?.({ block: "nearest", behavior: "instant" });
    targets[targets.length - 1]?.scrollIntoView?.({ block: "nearest", behavior: "instant" });
    const boxes = targets.map((el) => el.getBoundingClientRect()).filter((box) => box.width > 0);
    const around = union(boxes.map((box) => ({ x: box.x, y: box.y, width: box.width, height: box.height })));
    setHole(around ? spotlight(around, next) : null);
    const own = callout.current?.getBoundingClientRect();
    if (own && own.width > 0) setSize({ width: own.width, height: own.height });
  }, [step.target]);

  useEffect(() => {
    const frame = requestAnimationFrame(measure);
    window.addEventListener("resize", measure);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("resize", measure); };
  }, [measure, index, sidebar?.openMobile]);

  // Animations that end after the frame we measured in (the drawer sliding in) re-measure when they end; nothing runs on a timer.
  useEffect(() => {
    document.addEventListener("animationend", measure);
    document.addEventListener("transitionend", measure);
    return () => { document.removeEventListener("animationend", measure); document.removeEventListener("transitionend", measure); };
  }, [measure]);

  // On a phone a sidebar step opens the drawer first and the next step that is not in the sidebar closes it; a drawer the person opened is left alone.
  const wantDrawer = open && narrow && IN_SIDEBAR.has(step.target);
  useEffect(() => {
    if (!sidebar?.isMobile) return;
    if (wantDrawer && !sidebar.openMobile) { sidebar.setOpenMobile(true); openedByTour.current = true; }
    else if (!wantDrawer && openedByTour.current) { sidebar.setOpenMobile(false); openedByTour.current = false; }
  }, [wantDrawer, sidebar]);

  // Focus moves into the callout when the tour opens and returns to where it was when it ends.
  useEffect(() => {
    opener.current = document.activeElement;
    callout.current?.querySelector<HTMLElement>(FOCUSABLE + ":last-of-type")?.focus();
    return () => { if (opener.current instanceof HTMLElement) opener.current.focus(); };
  }, []);
  useEffect(() => { callout.current?.querySelector<HTMLElement>("button:last-of-type")?.focus(); }, [index]);

  const end = (outcome: TourOutcome) => {
    if (openedByTour.current) { sidebar?.setOpenMobile(false); openedByTour.current = false; }
    setOpen(false); void (replay ? endTour(outcome, true) : endTour(outcome)); onClose?.();
  };
  const next = () => (index === steps.length - 1 ? end("completed") : setIndex(index + 1));
  const back = () => setIndex((current) => Math.max(0, current - 1));

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Escape") { event.preventDefault(); end("skipped"); return; }
    if (event.key === "ArrowRight") { event.preventDefault(); next(); return; }
    if (event.key === "ArrowLeft") { event.preventDefault(); back(); return; }
    if (event.key !== "Tab") return;
    const items = [...(callout.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
    if (items.length === 0) return;
    const at = items.indexOf(document.activeElement as HTMLElement);
    const to = event.shiftKey ? (at <= 0 ? items.length - 1 : at - 1) : (at === items.length - 1 ? 0 : at + 1);
    event.preventDefault();
    items[to].focus();
  };

  if (!open) return null;
  const layout = narrow ? narrowLayout({ hole, viewport, size }) : "floating";
  const position = hole && !narrow ? placeCallout({ hole, viewport, size, placement: step.placement }) : null;
  return (
    <div onKeyDown={onKeyDown}>
      <Spotlight viewport={viewport} hole={hole} />
      <Callout ref={callout} layout={layout} whatsNew={whatsNew} step={step} index={index} total={steps.length} position={position} onNext={next} onBack={back} onSkip={() => end("skipped")} />
    </div>
  );
}
