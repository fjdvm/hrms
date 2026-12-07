import * as XLSX from "@e965/xlsx";
import { periodLabel } from "../attendance-format";
import type { PayrollLine } from "./report";

export const PAYROLL_FORMATS = ["xlsx", "csv"] as const;
export type PayrollFormat = (typeof PAYROLL_FORMATS)[number];
export const isPayrollFormat = (value: unknown): value is PayrollFormat => typeof value === "string" && (PAYROLL_FORMATS as readonly string[]).includes(value);

/** The columns, in order. Counts only: no pay rate, deduction, tax or ID number is ever in the file. */
export const PAYROLL_HEADINGS = [
  "Employee number", "Name", "Branch", "Days present", "Absences", "Lates", "Late minutes", "Undertime minutes",
  "Approved leave days", "Holidays", "Overtime hours", "Days with no data", "Note",
] as const;

type Cell = string | number;

/** A text cell that a spreadsheet would run as a formula is prefixed with an apostrophe, so it stays plain text in both formats. */
export const safeText = (value: string): string => (/^[=+\-@\t\r]/.test(value) ? `'${value}` : value);

const NO_DATA = "No data";

/** One Employee as the file's cells. An Employee with no counts has "No data" in every count column (never 0) and the reason in Note. */
export function cellsOf(line: PayrollLine): Cell[] {
  const head = [safeText(line.employeeNumber), safeText(line.name), safeText(line.branch)];
  const c = line.counts;
  if (!c) return [...head, NO_DATA, NO_DATA, NO_DATA, NO_DATA, NO_DATA, NO_DATA, line.holidays, NO_DATA, NO_DATA, line.note ?? NO_DATA];
  return [...head, c.present, c.absences, c.lates, c.lateMinutes, c.undertimeMinutes, c.approvedLeave, line.holidays, c.overtimeHours, c.noDataDays, ""];
}

const csvCell = (cell: Cell) => {
  const text = String(cell);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

/** The export as the bytes to send. Excel and CSV carry the same cells; only the encoding differs. */
export function payrollFile(lines: readonly PayrollLine[], format: PayrollFormat, period: { start: string; end: string }): { body: Uint8Array | string; type: string; name: string } {
  const table: Cell[][] = [[...PAYROLL_HEADINGS], ...lines.map(cellsOf)];
  const name = `payroll-inputs-${period.start}-to-${period.end}.${format}`;
  if (format === "csv") return { body: `\uFEFF${table.map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`, type: "text/csv; charset=utf-8", name };
  const sheet = XLSX.utils.aoa_to_sheet(table);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, periodLabel(period.start, period.end).replace(/[\\/?*[\]:]/g, "-").slice(0, 31));
  return { body: new Uint8Array(XLSX.write(book, { type: "array", bookType: "xlsx" }) as ArrayBuffer), type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", name };
}
