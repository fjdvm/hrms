import { COLUMN_KEYS, EMPLOYEE_COLUMNS, REASON_HEADING, ROW_HEADING } from "./columns";
import type { Rejection } from "./row-rules";
import { workbookBytes } from "./workbook";

export const REJECTED_FILE_NAME = "employee-import-rejected-rows.xlsx";

/**
 * The rejected rows as a file HR can fix and upload again: the template's own headings first (so a re-upload needs no mapping), then the
 * row number and the reasons. Original values are kept exactly as written. Cells are text, so nothing in them runs as a formula.
 */
export function buildRejectedRows(rejected: readonly Rejection[]): Uint8Array {
  const headings = [...EMPLOYEE_COLUMNS.map((column) => column.label), ROW_HEADING, REASON_HEADING];
  const rows = rejected.map((item) => [...COLUMN_KEYS.map((key) => item.values[key]), String(item.rowNumber), item.reasons.join(" ")]);
  return workbookBytes([{ name: "Employees", rows: [headings, ...rows], widths: [...EMPLOYEE_COLUMNS.map(() => 22), 16, 60] }]);
}
