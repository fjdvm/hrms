import * as XLSX from "@e965/xlsx";
import { describe, expect, it } from "vitest";
import { PAYROLL_HEADINGS, cellsOf, payrollFile, safeText } from "@/lib/payroll-export/file";
import type { PayrollLine } from "@/lib/payroll-export/report";

const counts = { present: 10, absences: 1, lates: 2, lateMinutes: 25, undertimeMinutes: 30, approvedLeave: 1, noDataDays: 0, overtimeHours: 1.5 };
const lines: PayrollLine[] = [
  { employeeNumber: "BR-1", name: "=HYPERLINK(\"x\")", branch: "Cainta", counts, holidays: 1, note: null },
  { employeeNumber: "BR-2", name: "Maria, Jr.", branch: "+Antipolo", counts: null, holidays: 0, note: "No attendance" },
];
const period = { start: "2026-11-16", end: "2026-11-30" };

describe("payroll file", () => {
  it("turns a text cell that starts with = + - @ into plain text", () => {
    for (const lead of ["=", "+", "-", "@"]) expect(safeText(`${lead}1`)).toBe(`'${lead}1`);
    expect(safeText("Cainta")).toBe("Cainta");
  });

  it("marks an Employee with no attendance as no data in every count column, never as zero", () => {
    const cells = cellsOf(lines[1]);
    expect(cells.slice(3, 6)).toEqual(["No data", "No data", "No data"]);
    expect(cells.filter((_, index) => index >= 3 && index <= 11 && index !== 9)).toEqual(Array(8).fill("No data")); // Holidays comes from the calendar, so it keeps its number
    expect(cells.at(-1)).toBe("No attendance");
  });

  it("carries the same values in Excel and CSV, and has no pay, deduction, tax or ID columns", () => {
    const csv = payrollFile(lines, "csv", period);
    const excel = payrollFile(lines, "xlsx", period);
    const text = (csv.body as string).replace(/^\uFEFF/, "");
    const fromCsv = XLSX.utils.sheet_to_json<string[]>(XLSX.read(text, { type: "string", raw: true }).Sheets.Sheet1, { header: 1, raw: false });
    // A trailing empty Note cell may be dropped by a reader; the values are what must match.
    const trim = (row: string[]) => { const cells = row.map(String); while (cells.at(-1) === "") cells.pop(); return cells; };
    const book = XLSX.read(excel.body as Uint8Array, { type: "array" });
    const fromExcel = XLSX.utils.sheet_to_json<string[]>(book.Sheets[book.SheetNames[0]], { header: 1, raw: false });
    expect(fromExcel.map(trim)).toEqual(fromCsv.map(trim));
    expect(fromExcel[0]).toEqual([...PAYROLL_HEADINGS]);
    expect(PAYROLL_HEADINGS.join(" ")).not.toMatch(/rate|salary|pay\b|deduction|tax|sss|philhealth|tin|pag-?ibig|biometric/i);
    expect(fromExcel[1][1]).toBe("'=HYPERLINK(\"x\")");
    expect(fromExcel[2][2]).toBe("'+Antipolo");
  });

  it("names the file after the period and quotes a cell with a comma", () => {
    const csv = payrollFile(lines, "csv", period);
    expect(csv.name).toBe("payroll-inputs-2026-11-16-to-2026-11-30.csv");
    expect(csv.body as string).toContain('"Maria, Jr."');
    expect(payrollFile(lines, "xlsx", period).type).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  });
});
