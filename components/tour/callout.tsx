import { forwardRef } from "react";
import type { TourStep } from "@/lib/tour/steps";

type Props = {
  whatsNew?: boolean; layout?: "floating" | "bottom" | "top"; step: TourStep; index: number; total: number; position: { x: number; y: number } | null;
  onNext: () => void; onBack: () => void; onSkip: () => void;
};

/**
 * One step: a dialog named by its title that announces "Step N of M". Back is hidden on the first step and Next reads Done on the last.
 * Nothing here moves, so reduced motion needs no special case. On a narrow screen it is fixed along the bottom (or the top, when the
 * outlined element would be under it) with no pointer.
 */
export const Callout = forwardRef<HTMLDivElement, Props>(function Callout({ whatsNew = false, layout = "floating", step, index, total, position, onNext, onBack, onSkip }, ref) {
  const last = index === total - 1;
  return (
    <div ref={ref} role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-text" data-tour-callout
      data-tour-layout={layout}
      style={layout === "bottom" ? { left: 12, right: 12, bottom: 12 } : layout === "top" ? { left: 12, right: 12, top: 12 } : position ? { left: position.x, top: position.y } : { left: "50%", top: "50%", transform: "translate(-50%, -50%)" }}
      className={`fixed z-[72] flex ${layout === "floating" ? "w-[min(260px,calc(100vw-24px))]" : "w-auto"} flex-col gap-[10px] border border-[#e6e1ee] bg-white p-[14px] shadow-[0_8px_24px_rgba(0,0,0,0.2)]`}>
      <p aria-live="polite" className="text-[11px] font-medium text-[#5b2a86]">{whatsNew && "What’s new · "}Step {index + 1} of {total}</p>
      <h2 id="tour-title" className="text-[15px] font-semibold leading-tight text-zinc-900">{step.title}</h2>
      <p id="tour-text" className="text-xs leading-[1.5] text-zinc-600">{step.text}</p>
      <div aria-hidden className="flex items-center gap-[6px]">
        {Array.from({ length: total }, (_, i) => <span key={i} data-tour-dot={i === index ? "current" : "other"} className={`h-[6px] rounded-full ${i === index ? "w-[16px] bg-[#5b2a86]" : "w-[6px] bg-[#d9d4e2]"}`} />)}
      </div>
      <div className="flex items-center gap-[8px]">
        <button type="button" onClick={onSkip} className="mr-auto px-[2px] py-[6px] text-xs text-zinc-600 hover:text-zinc-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#5b2a86]">Skip tour</button>
        {index > 0 && <button type="button" onClick={onBack} className="rounded-lg border border-[#e6e1ee] bg-white px-[12px] py-[6px] text-[13px] font-medium text-zinc-900 hover:bg-zinc-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#5b2a86]">Back</button>}
        <button type="button" onClick={onNext} className="rounded-lg bg-[#5b2a86] px-[12px] py-[6px] text-[13px] font-medium text-white hover:bg-[#4b2270] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5b2a86]">{last ? "Done" : "Next"}</button>
      </div>
    </div>
  );
});
