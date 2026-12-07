import type { TourPlacement } from "./steps";

/** Pure geometry for the spotlight and the callout, so each is tested without a screen. */
export type Rect = { x: number; y: number; width: number; height: number };
export type Size = { width: number; height: number };

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));

/** The outlined area: the target grown by `pad` on every side, kept inside the viewport. */
export function spotlight(target: Rect, viewport: Size, pad = 6): Rect {
  const x = Math.max(0, target.x - pad);
  const y = Math.max(0, target.y - pad);
  return { x, y, width: Math.min(viewport.width, target.x + target.width + pad) - x, height: Math.min(viewport.height, target.y + target.height + pad) - y };
}

/** Four rectangles that dim everything except the hole, so the highlighted element stays real, visible and clickable by assistive technology. */
export function dimRects(viewport: Size, hole: Rect): Rect[] {
  const right = hole.x + hole.width;
  const bottom = hole.y + hole.height;
  return [
    { x: 0, y: 0, width: viewport.width, height: hole.y },
    { x: 0, y: bottom, width: viewport.width, height: Math.max(0, viewport.height - bottom) },
    { x: 0, y: hole.y, width: hole.x, height: hole.height },
    { x: right, y: hole.y, width: Math.max(0, viewport.width - right), height: hole.height },
  ];
}

/** Where the callout's top-left goes: beside the target on the chosen side, kept `margin` inside the viewport. */
export function placeCallout({ hole, viewport, size, placement, gap = 12, margin = 12 }: { hole: Rect; viewport: Size; size: Size; placement: TourPlacement; gap?: number; margin?: number }) {
  const maxX = viewport.width - size.width - margin;
  const maxY = viewport.height - size.height - margin;
  if (placement === "right") return { x: clamp(hole.x + hole.width + gap, margin, maxX), y: clamp(hole.y + hole.height / 2 - size.height / 2, margin, maxY) };
  if (placement === "below") return { x: clamp(hole.x + hole.width - size.width, margin, maxX), y: clamp(hole.y + hole.height + gap, margin, maxY) };
  return { x: clamp(hole.x, margin, maxX), y: clamp(hole.y - size.height - gap, margin, maxY) };
}

/** The smallest rectangle holding every rectangle, so a step can outline all the tabs of an area at once. */
export function union(rects: readonly Rect[]): Rect | null {
  if (rects.length === 0) return null;
  const left = Math.min(...rects.map((r) => r.x));
  const top = Math.min(...rects.map((r) => r.y));
  const right = Math.max(...rects.map((r) => r.x + r.width));
  const bottom = Math.max(...rects.map((r) => r.y + r.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** The widest viewport that counts as a phone: the same breakpoint the sidebar turns into a drawer at. */
export const NARROW_MAX_WIDTH = 767;
export const isNarrow = (viewport: Size) => viewport.width <= NARROW_MAX_WIDTH;

/**
 * On a narrow screen the callout is fixed along the bottom with no pointer. If the outlined element would sit under it (the profile card at the
 * foot of the drawer), the callout goes along the top instead so the element is never covered.
 */
export function narrowLayout({ hole, viewport, size, margin = 12, gap = 12 }: { hole: Rect | null; viewport: Size; size: Size; margin?: number; gap?: number }): "bottom" | "top" {
  if (!hole) return "bottom";
  const calloutTop = viewport.height - margin - size.height;
  return hole.y + hole.height + gap > calloutTop && hole.y < viewport.height ? "top" : "bottom";
}
