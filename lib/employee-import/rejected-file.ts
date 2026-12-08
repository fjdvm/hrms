import * as XLSX from "@e965/xlsx";
import { safeText } from "../payroll-export/file";
import { IMPORT_COLUMNS, MAX_IMPORT_ROWS } from "./headings";
import type { RejectedRow } from "./rules";
import { TEMPLATE_TYPE } from "./template";

export const REJECTED_NAME = "employee-import-rejected-rows.xlsx";
const CELL_MAX = 500;

/** The rejected rows as the dialog sends them back, checked: a list of at most one import's rows, each with a row number, a reason and text cells. Null when it is anything else. */
export function parseRejectedRows(input: unknown): RejectedRow[] | null {
  if (!Array.isArray(input) || input.length > MAX_IMPORT_ROWS) return null;
  const rows: RejectedRow[] = [];
  for (const item of input as Record<string, unknown>[]) {
    const values = item?.values as Record<string, unknown> | undefined;
    if (!item || !Number.isInteger(item.line) || (item.line as number) < 1 || typeof item.reason !== "string" || item.reason.length > CELL_MAX || !values || typeof values !== "object") return null;
    const cells: Record<string, string> = {};
    for (const { key } of IMPORT_COLUMNS) {
      const cell = values[key];
      if (typeof cell !== "string" || cell.length > CELL_MAX) return null;
      cells[key] = cell;
    }
    rows.push({ line: item.line as number, reason: item.reason, values: cells as RejectedRow["values"] });
  }
  return rows;
}

/**
 * Every rejected row with its row number, the reason and its original cells, under the template's own headings so HR can fix it and upload it
 * again. A cell a spreadsheet would run as a formula is written as plain text. Built on demand; never stored.
 */
export function rejectedRowsFile(rows: readonly RejectedRow[]): { body: Uint8Array; type: string; name: string } {
  const table = [["Row", "Reason", ...IMPORT_COLUMNS.map(({ heading }) => heading)], ...rows.map((row) => [row.line, safeText(row.reason), ...IMPORT_COLUMNS.map(({ key }) => safeText(row.values[key]))])];
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(table), "Rejected rows");
  return { body: new Uint8Array(XLSX.write(book, { type: "array", bookType: "xlsx" }) as ArrayBuffer), type: TEMPLATE_TYPE, name: REJECTED_NAME };
}
