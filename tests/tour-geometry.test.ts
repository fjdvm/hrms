import { expect, it } from "vitest";
import { dimRects, placeCallout, spotlight, union } from "@/lib/tour/geometry";

const viewport = { width: 1000, height: 700 };
const size = { width: 260, height: 180 };

it("outlines the target with padding, kept inside the viewport", () => {
  expect(spotlight({ x: 100, y: 100, width: 50, height: 40 }, viewport)).toEqual({ x: 94, y: 94, width: 62, height: 52 });
  expect(spotlight({ x: 0, y: 0, width: 240, height: 700 }, viewport)).toEqual({ x: 0, y: 0, width: 246, height: 700 });
  expect(spotlight({ x: 960, y: 10, width: 40, height: 30 }, viewport).width).toBe(46);
});

it("dims everything but the hole with four rectangles that tile the viewport", () => {
  const hole = { x: 100, y: 200, width: 300, height: 100 };
  const rects = dimRects(viewport, hole);
  expect(rects).toHaveLength(4);
  const area = rects.reduce((sum, r) => sum + r.width * r.height, 0);
  expect(area).toBe(viewport.width * viewport.height - hole.width * hole.height);
  for (const r of rects) expect(r.width >= 0 && r.height >= 0).toBe(true);
});

it("places the callout to the right of a sidebar item, centred on it", () => {
  expect(placeCallout({ hole: { x: 0, y: 300, width: 240, height: 40 }, viewport, size, placement: "right" })).toEqual({ x: 252, y: 230 });
});

it("places the callout below the bell with its right edge on the bell's", () => {
  expect(placeCallout({ hole: { x: 950, y: 10, width: 40, height: 40 }, viewport, size, placement: "below" })).toEqual({ x: 728, y: 62 });
});

it("places the callout above the profile card and keeps it inside the viewport at every edge", () => {
  expect(placeCallout({ hole: { x: 10, y: 600, width: 220, height: 90 }, viewport, size, placement: "above" })).toEqual({ x: 12, y: 408 });
  const tight = placeCallout({ hole: { x: 990, y: 0, width: 10, height: 10 }, viewport: { width: 300, height: 200 }, size, placement: "right" });
  expect(tight.x).toBeGreaterThanOrEqual(12);
  expect(tight.y).toBeGreaterThanOrEqual(12);
});

it("the union of several tabs is the smallest rectangle holding them all, and nothing gives none", () => {
  expect(union([])).toBeNull();
  expect(union([{ x: 10, y: 100, width: 200, height: 40 }])).toEqual({ x: 10, y: 100, width: 200, height: 40 });
  expect(union([{ x: 10, y: 100, width: 200, height: 40 }, { x: 10, y: 180, width: 180, height: 40 }, { x: 20, y: 140, width: 150, height: 30 }])).toEqual({ x: 10, y: 100, width: 200, height: 120 });
});
