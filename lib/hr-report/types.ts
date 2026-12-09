import type { DashboardRange } from "../dashboard";

/** How a figure is written: a whole count, a percent (one decimal), whole days or a one-decimal number such as a score. */
export type FigureKind = "count" | "percent" | "days" | "decimal";

/** One summary row: this period against the Previous period. A null side is "no data", never 0. `better` colours the change; "none" leaves it neutral. */
export type Metric = { label: string; current: number | null; previous: number | null; kind: FigureKind; better: "higher" | "lower" | "none" };

/** A small table. `asOf` marks a snapshot taken when the report was generated, which the range does not change. Cells are text or numbers, never names. */
export type ReportTable = { title: string; columns: string[]; rows: (string | number)[][]; asOf?: boolean };

/** One numbered section of the report: a Module's summary rows, its tables and any plain remark such as "No attendance imported for this range". */
export type ReportSection = { id: string; module: string; title: string; subtitle?: string; metrics: Metric[]; tables: ReportTable[]; remarks: string[] };

export type ReportTile = { label: string; figure: string; detail: string };

export type HrReport = {
  range: { id: string; label: string; start: string; end: string; previousStart: string; previousEnd: string };
  generatedAt: string;
  preparedBy: string;
  includes: string[];
  tiles: ReportTile[];
  sections: ReportSection[];
  notes: string[];
};

/** A Module's reader: everything it reads is read-only and takes the range. */
export type SectionReader = (range: DashboardRange, now: Date) => Promise<Omit<ReportSection, "id">>;

export const metric = (label: string, current: number | null, previous: number | null, kind: FigureKind = "count", better: Metric["better"] = "higher"): Metric => ({ label, current, previous, kind, better });
export const emptySection = (module: string, title: string, subtitle?: string): Omit<ReportSection, "id"> => ({ module, title, subtitle, metrics: [], tables: [], remarks: [] });
