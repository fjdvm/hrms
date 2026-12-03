/**
 * Headcount Trend: how the number of Employees changed over the Dashboard Range. People are counted by start date,
 * whatever their status, so an Employee hired but not yet started is not counted until their start date. Pure: the
 * query lives in dashboard-employee-counts.ts and the layout only draws what `buildHeadcountTrend` returns.
 */

/** The six monthly bars, ending with the current month. */
export const HEADCOUNT_MONTHS = 6;

const MANILA_OFFSET_MS = 8 * 3_600_000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A month and the last day whose start dates count towards it: its own last day, or today for the current month. */
export interface HeadcountMonthEnd {
  /** "YYYY-MM", Manila time. */
  month: string;
  /** "YYYY-MM-DD". */
  asOf: string;
}

/** What the read supplies: Employee counts by start date for one period, and the Ending headcount of each recent month. */
export interface HeadcountCounts {
  /** The period the figures cover, as the Dashboard Range described it when they were read. */
  period: { start: string; end: string; phrase: string };
  /** Employees whose start date is before the period. */
  before: number;
  /** Employees whose start date is inside the period. */
  joiners: number;
  /** Employees whose start date is after the period. */
  later: number;
  months: { month: string; total: number }[];
}

export interface HeadcountBar {
  month: string;
  /** "Jul". */
  label: string;
  total: number;
  /** The current month, drawn as the strong bar. */
  current: boolean;
}

export interface HeadcountTrendData {
  /** "Headcount grew by 5 this month." */
  headline: string;
  starting: number;
  /** "Before 1 Dec". */
  startingNote: string;
  joiners: number;
  /** "Started this month". */
  joinersNote: string;
  /** Starting plus Joiners. */
  ending: number;
  /** "2 starting later". */
  endingNote: string;
  /** Ending minus Starting. */
  net: number;
  bars: HeadcountBar[];
}

const pad = (n: number) => String(n).padStart(2, "0");

/** The last six Manila months with the day each is counted to, the current month counting to today. */
export function headcountMonthEnds(now: Date): HeadcountMonthEnd[] {
  const manila = new Date(now.getTime() + MANILA_OFFSET_MS);
  const [year, month, today] = [manila.getUTCFullYear(), manila.getUTCMonth(), manila.getUTCDate()];
  return Array.from({ length: HEADCOUNT_MONTHS }, (_, i) => {
    const first = new Date(Date.UTC(year, month - (HEADCOUNT_MONTHS - 1) + i, 1));
    const [y, m] = [first.getUTCFullYear(), first.getUTCMonth()];
    const lastDay = i === HEADCOUNT_MONTHS - 1 ? today : new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return { month: `${y}-${pad(m + 1)}`, asOf: `${y}-${pad(m + 1)}-${pad(lastDay)}` };
  });
}

/** "1 Dec" for "2026-12-01". */
const dayMonth = (isoDay: string) => `${Number(isoDay.slice(8))} ${MONTHS[Number(isoDay.slice(5, 7)) - 1]}`;

function headline(net: number, ending: number, phrase: string): string {
  if (net > 0) return `Headcount grew by ${net} ${phrase}.`;
  if (net < 0) return `Headcount shrank by ${-net} ${phrase}.`;
  return `Headcount held at ${ending} ${phrase}.`;
}

/** The widget's figures, or null (shown as "Nothing to show yet") when there are no Employee records at all. */
export function buildHeadcountTrend(counts: HeadcountCounts | undefined): HeadcountTrendData | null {
  if (!counts || counts.before + counts.joiners + counts.later === 0) return null;
  const { period, before, joiners, later } = counts;
  const ending = before + joiners;
  const net = ending - before;
  const current = counts.months.length - 1;
  return {
    headline: headline(net, ending, period.phrase),
    starting: before,
    startingNote: `Before ${dayMonth(period.start)}`,
    joiners,
    joinersNote: `Started ${period.phrase}`,
    ending,
    endingNote: later > 0 ? `${later} starting later` : "None starting later",
    net,
    bars: counts.months.map((m, i) => ({ month: m.month, label: MONTHS[Number(m.month.slice(5)) - 1], total: m.total, current: i === current })),
  };
}
