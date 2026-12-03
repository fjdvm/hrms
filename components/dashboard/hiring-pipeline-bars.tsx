import type { HiringPipelineBar, HiringPipelineData } from "@/lib/dashboard";

/** Height in px of the tallest column; the others scale by count (Figma: 190 px at the 1440 px frame, trimmed to fit the 24 rem card). */
const TRACK_PX = 140;

/** "Screening keeps 44% of applicants. Of those interviewed, 41% get an offer." Left out when there are no applicants. */
export function pipelineClosingLine(bars: HiringPipelineBar[]): string | null {
  const at = (stage: HiringPipelineBar["stage"]) => bars.find((b) => b.stage === stage);
  const screening = at("Screening");
  const interview = at("Interview");
  const offer = at("Offer");
  if (!screening || !at("Applied")?.count) return null;
  const kept = `Screening keeps ${screening.percent}% of applicants.`;
  if (!interview?.count || !offer) return kept;
  return `${kept} Of those interviewed, ${Math.round((offer.count / interview.count) * 100)}% get an offer.`;
}

export function HiringPipelineBars({ data }: { data: HiringPipelineData }) {
  const max = Math.max(1, ...data.bars.map((bar) => bar.count));
  const closing = pipelineClosingLine(data.bars);
  return (
    <>
      <p className="mb-md text-base font-semibold text-foreground">{data.headline}</p>
      <ul className="flex min-h-0 flex-1 items-end gap-5 overflow-y-auto">
        {data.bars.map((bar) => {
          const hired = bar.stage === "Hired";
          return (
            <li key={bar.stage} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
              <p className="text-label-sm font-semibold text-foreground/80">{bar.count}</p>
              <div
                role="presentation"
                className={`w-full rounded-t-md rounded-b-[2px] ${hired ? "bg-primary" : "bg-[#c9b3e6]"}`}
                style={{ height: Math.max(2, Math.round((bar.count / max) * TRACK_PX)) }}
              />
              <p className={`text-label-sm ${hired ? "font-semibold text-primary" : "font-normal text-muted-foreground"}`}>{bar.stage}</p>
              <p className="text-center text-[11px] leading-4 text-muted-foreground/80">{bar.percent}% of applicants</p>
            </li>
          );
        })}
      </ul>
      {closing && <p className="mt-md text-label-sm font-normal text-muted-foreground">{closing}</p>}
    </>
  );
}
