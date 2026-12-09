import ExcelJS from "exceljs";
import { expect, it } from "vitest";
import { mayExportReport, reportRoles } from "@/lib/hr-report/config";
import { changeOf, formatChange, formatFigure, formatPercentChange, share, toneOf } from "@/lib/hr-report/figures";
import { reportModulesFor } from "@/lib/hr-report/modules";
import { CERTIFICATION, notesFor } from "@/lib/hr-report/notes";
import { metric, type HrReport } from "@/lib/hr-report/types";
import { hrReportXlsx } from "@/lib/hr-report/xlsx";

it("names nobody when HR_REPORT_ROLES is unset or empty, and ignores case and extra spaces", () => {
  expect(reportRoles({})).toEqual([]);
  expect(mayExportReport("Admin", {})).toBe(false);
  expect(mayExportReport("Admin", { HR_REPORT_ROLES: " " })).toBe(false);
  const env = { HR_REPORT_ROLES: "Admin,  hrms   manager ," };
  expect(mayExportReport("ADMIN", env)).toBe(true);
  expect(mayExportReport(" HRMS Manager", env)).toBe(true);
  expect(mayExportReport("HR Officer", env)).toBe(false);
  expect(mayExportReport("", env)).toBe(false);
});

it("gives a Staff member only the sections of the Modules they hold, and Needs attention only with an attention Module", () => {
  expect(reportModulesFor(["/training", "/dashboard"])).toEqual(["Training"]);
  expect(reportModulesFor(["/interviews", "/training"])).toEqual(["Interviews", "Training", "Dashboard"]);
  expect(reportModulesFor(["/dashboard"])).toEqual([]);
});

it("writes a note only for a Module that is in the report", () => {
  const training = notesFor(["Training"]);
  expect(training.some((note) => note.includes("Training is held"))).toBe(true);
  expect(training.some((note) => note.includes("Attendance is counted"))).toBe(false);
  expect(training.some((note) => note.includes("Closed and Filled"))).toBe(false);
  expect(notesFor([]).length).toBe(3);
  expect(CERTIFICATION).toContain("certifies");
});

it("reads a missing figure as No data, never 0, and leaves out a comparison with a missing side", () => {
  expect(formatFigure(null, "count")).toBe("No data");
  expect(formatFigure(0, "count")).toBe("0");
  expect(formatFigure(12.34, "percent")).toBe("12.3%");
  expect(formatFigure(1, "days")).toBe("1 day");
  const row = metric("Hired", null, 4);
  expect(changeOf(row)).toBeNull();
  expect(formatChange(row)).toBe("—");
  expect(formatPercentChange(metric("Hired", 5, 0))).toBe("—");
  expect(formatPercentChange(metric("Hired", 6, 4))).toBe("▲ 50.0%");
  expect(formatChange(metric("Rate", 50, 60, "percent"))).toBe("−10.0 pts");
  expect(share(1, 0)).toBeNull();
  expect(share(1, 3)).toBe(33.3);
});

it("colours a change by whether higher or lower is better", () => {
  expect(toneOf(metric("Hired", 6, 4))).toBe("good");
  expect(toneOf(metric("Days to hire", 6, 4, "days", "lower"))).toBe("bad");
  expect(toneOf(metric("Seen", 6, 4, "count", "none"))).toBe("none");
  expect(toneOf(metric("Hired", 4, 4))).toBe("none");
});

const report: HrReport = {
  range: { id: "this-month", label: "This month", start: "2026-10-01", end: "2026-10-28", previousStart: "2026-09-03", previousEnd: "2026-09-30" },
  generatedAt: "2026-10-28T12:05:00.000Z", preparedBy: "Ada", includes: ["Training"],
  tiles: [{ label: "Interviews this week", figure: "0", detail: "None today" }],
  sections: [{ id: "s1", module: "Training", title: "Training", metrics: [metric("Held", 3, null)], tables: [{ title: "By type", columns: ["Type", "Count"], rows: [["=cmd", 2], ["Safety", 1]] }], remarks: [] }],
  notes: ["One.", "Two."],
};

it("writes the report as one HR Report sheet with numbered sections, notes, no signature and no formulas from text", async () => {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(Buffer.from(await hrReportXlsx(report)) as never);
  expect(book.worksheets.map((sheet) => sheet.name)).toEqual(["HR Report"]);
  const cells = new Set<string>();
  book.worksheets[0].eachRow((row) => row.eachCell((cell) => cells.add(String(cell.value))));
  expect(cells).toContain("1. Training");
  expect(cells).toContain("1. One.");
  expect(cells).toContain("No data");
  expect(cells).toContain("'=cmd");
  expect(cells).not.toContain("=cmd");
  expect([...cells].some((value) => /signature/i.test(value))).toBe(false);
});
