import type { DashboardRange } from "../../dashboard";

/** The range and its Previous period as the four timestamps most queries take: $1 and $2 are this period's start and end, $3 and $4 the previous one's. */
export const periodParams = (range: DashboardRange): string[] => [
  range.from.toISOString(), range.to.toISOString(), range.previous.from.toISOString(), range.previous.to.toISOString(),
];

/** The same four as Manila days (start and end inclusive), for columns that hold a date. */
export const dayParams = (range: DashboardRange): string[] => [range.start, range.end, range.previous.start, range.previous.end];
