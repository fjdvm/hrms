import type { HeadcountTrendData } from "@/lib/dashboard-headcount";

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

function Stat({ label, value, note }: { label: string; value: React.ReactNode; note: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <p className="h-8 text-[13px] font-medium leading-4 text-muted-foreground">{label}</p>
      <p className="text-[26px] font-bold leading-8 text-foreground">{value}</p>
      <p className="text-label-sm text-muted-foreground">{note}</p>
    </div>
  );
}

/** Headline, the five figures, and six monthly bars of Ending headcount, the current month the strong one. */
export function HeadcountTrendChart({ data }: { data: HeadcountTrendData }) {
  const max = Math.max(1, ...data.bars.map((bar) => bar.total));
  return (
    <>
      <p className="mb-md text-base font-semibold text-foreground">{data.headline}</p>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
        <Stat label="Starting headcount" value={data.starting} note={data.startingNote} />
        <Stat label="Joiners" value={signed(data.joiners)} note={data.joinersNote} />
        <Stat
          label="Leavers"
          value={<span className="text-sm font-bold leading-8">Not tracked yet</span>}
          note="Not recorded"
        />
        <Stat label="Ending headcount" value={data.ending} note={data.endingNote} />
        <Stat label="Net change" value={signed(data.net)} note="End minus start" />
      </div>
      <ol
        className="mt-md flex min-h-40 flex-1 gap-4"
        aria-label="Ending headcount by month"
      >
        {data.bars.map((bar) => (
          <li key={bar.month} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
            <div className="relative w-full flex-1 pt-6">
              <div className="relative h-full w-full">
                <div
                  className={`absolute bottom-0 left-1/2 w-14 max-w-full -translate-x-1/2 rounded-[5px] bg-primary ${bar.current ? "" : "opacity-45"}`}
                  style={{ height: `${(bar.total / max) * 100}%` }}
                >
                  <span className="absolute bottom-full left-1/2 mb-1.5 -translate-x-1/2 text-[12px] font-normal leading-4 text-muted-foreground">
                    {bar.total}
                  </span>
                </div>
              </div>
            </div>
            <p className="text-[12px] font-normal leading-4 text-muted-foreground">{bar.label}</p>
          </li>
        ))}
      </ol>
    </>
  );
}
