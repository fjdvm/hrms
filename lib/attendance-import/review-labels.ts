import type { RejectionReason } from "./analyse";
import type { Review } from "./service";
import { periodLabel } from "../attendance-format";

/** What HR reads beside the count of rejected days. */
export const REJECTION_LABELS: Record<RejectionReason, string> = {
  "outside-period": "Date outside the file's period",
  "invalid-time": "Time that is not a valid clock time",
  "invalid-date": "Date that is not a valid date (use 2026-11-03)",
  unlinked: "Biometric ID not linked (skipped)",
  "invalid-biometric-id": "Biometric ID is not a valid number",
  "duplicate-in-batch": "Same Employee and date twice in the file",
};

const DAY = 86_400_000;
const days = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);

/**
 * The note under the preview: what the rows cover against the period the file names. Days the rows do not reach count as missing data,
 * never as absences, so Performance does not penalise them. Null when the rows cover the whole period.
 */
export function coverageNote(coverage: Review["coverage"]): string | null {
  if (!coverage.rowsFrom || !coverage.rowsTo) return null;
  if (coverage.covers) return null;
  const covered = periodLabel(coverage.rowsFrom, coverage.rowsTo);
  const early = coverage.startsLate ? days(coverage.expectedFrom, coverage.rowsFrom) : 0;
  const late = coverage.endsEarly ? days(coverage.rowsTo, coverage.expectedTo) : 0;
  const missing = early + late;
  const runs = coverage.endsEarly ? `The period runs to ${periodLabel(coverage.expectedTo, coverage.expectedTo)}` : `The period starts ${periodLabel(coverage.expectedFrom, coverage.expectedFrom)}`;
  return `Covers ${covered}. ${runs}, so ${missing} ${missing === 1 ? "day is" : "days are"} not covered yet. They count as missing data, not as absences.`;
}
