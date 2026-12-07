import * as XLSX from "@e965/xlsx";

/** A small sheet shaped like the scanner's Attendance Logs report: period text, day header, then a block per person. */
export const LOGS: string[][] = [
  ["Attendance Record Report", "", "", "", ""],
  ["Att. Time", "2026-11-01 ~ 2026-11-04", "", "", ""],
  ["Tabulation", "", "", "", ""],
  ["", "1", "2", "3", "4"],
  ["ID:", "101", "Name:", "Maria", ""],
  ["", "08:01\n12:00\n17:03", "07:58", "", "09:00\n18:00"],
  ["", "", "", "", ""],
  ["", "", "", "", ""],
  ["ID:", "102", "Name:", "Juan", ""],
  ["", "08:10\n17:00", "08:11\n17:01", "25:99", ""],
  ["", "", "", "", ""],
  ["", "", "", "", ""],
  ["ID:", "999", "Name:", "Pedro", ""],
  ["", "08:00\n17:00", "", "", ""],
  ["", "", "", "", ""],
  ["", "", "", "", ""],
];

const OTHER: string[][] = [["Schedule"], ["Shift", "08:00", "17:00"]];

export function workbook(format: "biff8" | "xlsx", rows: string[][] = LOGS, sheetName = "Attendance Logs"): Uint8Array {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(OTHER), "Schedule");
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), sheetName);
  return new Uint8Array(XLSX.write(book, { type: "buffer", bookType: format }));
}

/** The logs sheet alone as .csv: one sheet, named after nothing. */
export function csv(rows: string[][] = LOGS): Uint8Array {
  return new TextEncoder().encode(XLSX.utils.sheet_to_csv(XLSX.utils.aoa_to_sheet(rows)));
}
