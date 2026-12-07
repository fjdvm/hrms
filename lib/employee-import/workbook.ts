import * as XLSX from "@e965/xlsx";

export type SheetData = { name: string; rows: string[][]; widths?: number[] };
export const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/**
 * A .xlsx file from plain text rows. Every cell is written as a string, so a value that starts with = + - or @ is shown as text and never
 * run as a formula, and a phone number keeps its leading zero. Built on demand and never stored.
 */
export function workbookBytes(sheets: readonly SheetData[]): Uint8Array {
  const book = XLSX.utils.book_new();
  for (const sheet of sheets) {
    const worksheet: XLSX.WorkSheet = {};
    sheet.rows.forEach((row, r) => row.forEach((value, c) => { worksheet[XLSX.utils.encode_cell({ r, c })] = { t: "s", v: value }; }));
    const width = Math.max(1, ...sheet.rows.map((row) => row.length));
    worksheet["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(0, sheet.rows.length - 1), c: width - 1 } });
    if (sheet.widths) worksheet["!cols"] = sheet.widths.map((wch) => ({ wch }));
    XLSX.utils.book_append_sheet(book, worksheet, sheet.name);
  }
  return new Uint8Array(XLSX.write(book, { type: "array", bookType: "xlsx" }) as ArrayBuffer);
}
