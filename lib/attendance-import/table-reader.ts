import type { Sheet } from "./sheet-reader";

/** A plain table: one row of column headings and the rows under it, as text. Cells are never interpreted here. */
export type Table = { sheetName: string; headers: string[]; rows: string[][] };

export const MAX_TABLE_ROWS = 50_000;
export const MAX_COLUMNS = 60;
const trim = (cell: string) => cell.replace(/\s+/g, " ").trim();

/**
 * The first sheet that looks like a table: a heading row of at least three filled cells, then at least one row of data. Blank headings
 * become "Column 3" so HR can still map them. Null when no sheet has that shape or it is wider or longer than a real report.
 */
export function readTable(sheets: readonly Sheet[]): Table | null {
  for (const sheet of sheets) {
    const start = sheet.cells.findIndex((row) => row.filter((cell) => trim(cell)).length >= 3);
    if (start === -1) continue;
    const width = Math.max(...sheet.cells.slice(start).map((row) => row.length));
    if (width > MAX_COLUMNS) return null;
    const last = sheet.cells[start].reduce((at, cell, index) => (trim(cell) ? index : at), 0);
    const headers = Array.from({ length: last + 1 }, (_, index) => trim(sheet.cells[start][index] ?? "").slice(0, 80) || `Column ${index + 1}`);
    const rows = sheet.cells.slice(start + 1).filter((row) => row.some((cell) => trim(cell))).map((row) => headers.map((_, index) => trim(row[index] ?? "")));
    if (rows.length === 0 || rows.length > MAX_TABLE_ROWS) continue;
    return { sheetName: sheet.name, headers, rows };
  }
  return null;
}
