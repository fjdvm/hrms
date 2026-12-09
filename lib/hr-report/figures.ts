import type { FigureKind, Metric } from "./types";

const NO_DATA = "No data";
const peso = new Intl.NumberFormat("en-US");

/** A figure as the report writes it. A null figure is "No data", never 0. */
export function formatFigure(value: number | null, kind: FigureKind): string {
  if (value === null) return NO_DATA;
  if (kind === "percent") return `${value.toFixed(1)}%`;
  if (kind === "days") return `${peso.format(Math.round(value))} ${Math.round(value) === 1 ? "day" : "days"}`;
  if (kind === "decimal") return value.toFixed(1);
  return peso.format(Math.round(value));
}

/** The change from the Previous period, or null when either side has no data. Percent figures change in points, the rest in their own unit. */
export function changeOf({ current, previous }: Pick<Metric, "current" | "previous">): number | null {
  return current === null || previous === null ? null : current - previous;
}

export function formatChange(row: Metric): string {
  const change = changeOf(row);
  if (change === null) return "—";
  const sign = change > 0 ? "+" : change < 0 ? "−" : "";
  const body = formatFigure(Math.abs(change), row.kind === "percent" ? "decimal" : row.kind);
  return `${sign}${body}${row.kind === "percent" ? " pts" : ""}`;
}

/** The percent change, left out when the Previous period is zero or missing, as on the Dashboard cards. */
export function percentChange(row: Pick<Metric, "current" | "previous">): number | null {
  if (row.current === null || !row.previous) return null;
  return ((row.current - row.previous) / row.previous) * 100;
}

export function formatPercentChange(row: Metric): string {
  const value = percentChange(row);
  if (value === null || row.kind === "percent") return "—";
  const rounded = Math.round(Math.abs(value) * 10) / 10;
  return rounded === 0 ? "0.0%" : `${value > 0 ? "▲" : "▼"} ${rounded.toFixed(1)}%`;
}

/** "good", "bad" or "none" for colouring a change. */
export function toneOf(row: Metric): "good" | "bad" | "none" {
  const change = changeOf(row);
  if (change === null || change === 0 || row.better === "none") return "none";
  return change > 0 === (row.better === "higher") ? "good" : "bad";
}

/** Whole-number percent of a part, one decimal, or null when there is no whole to take it of. */
export const share = (part: number, whole: number): number | null => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : null);
