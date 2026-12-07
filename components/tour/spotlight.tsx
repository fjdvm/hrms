import { dimRects, type Rect, type Size } from "@/lib/tour/geometry";

const box = (rect: Rect): React.CSSProperties => ({ left: rect.x, top: rect.y, width: rect.width, height: rect.height });

/**
 * Dims the page with four rectangles around the highlighted element and outlines it. The element itself is not covered by anything that hides it from
 * assistive technology: every layer here is decoration (`aria-hidden`), and a transparent blocker over the hole keeps a click from leaving the page.
 */
export function Spotlight({ viewport, hole }: { viewport: Size; hole: Rect | null }) {
  const dim = "fixed bg-[rgba(18,13,26,0.45)]";
  if (!hole) return <div aria-hidden data-tour-dim className={`${dim} inset-0 z-[70]`} />;
  return (
    <div aria-hidden data-tour-spotlight className="z-[70]">
      {dimRects(viewport, hole).map((rect, i) => <div key={i} data-tour-dim className={`${dim} z-[70]`} style={box(rect)} />)}
      <div data-tour-blocker className="fixed z-[70]" style={box(hole)} />
      <div data-tour-outline className="pointer-events-none fixed z-[71] border-2 border-[#5b2a86]" style={box(hole)} />
    </div>
  );
}
