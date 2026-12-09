import ExcelJS from "exceljs";
import { changeOf, percentChange } from "./figures";
import type { FigureKind, HrReport, Metric } from "./types";

const PURPLE = "FF5B2A86";
const LILAC = "FFF3E8FF";
const GREY = "FFF4F4F5";
const FORMATS: Record<FigureKind, string> = { count: "#,##0", percent: "0.0\"%\"", days: "#,##0\" days\"", decimal: "0.0" };
const COLUMNS = 7;

/** A text cell a spreadsheet would run as a formula is prefixed with an apostrophe, so it stays plain text. */
const safe = (value: string | number): string | number => (typeof value === "string" && /^[=+\-@\t\r]/.test(value) ? `'${value}` : value);

function bar(sheet: ExcelJS.Worksheet, text: string) {
  const row = sheet.addRow([text]);
  sheet.mergeCells(row.number, 1, row.number, COLUMNS);
  row.font = { bold: true, size: 13, color: { argb: PURPLE } };
  row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: LILAC } };
  row.height = 22;
}

function header(sheet: ExcelJS.Worksheet, labels: string[]) {
  const row = sheet.addRow(labels);
  row.font = { bold: true, color: { argb: "FF52525B" } };
  row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: GREY } };
  row.eachCell((cell, index) => { cell.border = { bottom: { style: "thin", color: { argb: "FFA1A1AA" } } }; if (index > 1) cell.alignment = { horizontal: "right" }; });
}

function metricRow(sheet: ExcelJS.Worksheet, m: Metric) {
  const change = changeOf(m);
  const pct = m.kind === "percent" ? null : percentChange(m);
  const row = sheet.addRow([m.label, m.current ?? "No data", m.previous ?? "No data", change ?? "—", pct === null ? "—" : pct / 100]);
  for (const col of [2, 3]) if (typeof row.getCell(col).value === "number") row.getCell(col).numFmt = FORMATS[m.kind];
  if (change !== null) row.getCell(4).numFmt = m.kind === "percent" ? "+0.0\" pts\";-0.0\" pts\";0.0\" pts\"" : `+${FORMATS[m.kind]};-${FORMATS[m.kind]};${FORMATS[m.kind]}`;
  if (pct !== null) row.getCell(5).numFmt = "+0.0%;-0.0%;0.0%";
  row.eachCell((cell, index) => { if (index > 1) cell.alignment = { horizontal: "right" }; });
}

/** The report as one "HR Report" sheet: the header block, the tiles, each numbered section stacked, the notes and Prepared by. No signature: that is the PDF only. */
export async function hrReportXlsx(report: HrReport): Promise<Uint8Array> {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("HR Report", { views: [{ showGridLines: false }] });
  sheet.columns = [{ width: 46 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 18 }];

  sheet.addRow(["Bren Raphael's · HR Report"]).font = { bold: true, size: 16, color: { argb: PURPLE } };
  sheet.addRow([report.range.label]).font = { color: { argb: "FF52525B" } };
  sheet.addRow([]);
  sheet.addRow(["Compared with", `${report.range.previousStart} to ${report.range.previousEnd}`]);
  sheet.addRow(["Prepared by", report.preparedBy]);
  sheet.addRow(["Generated", new Date(report.generatedAt).toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" })]);
  sheet.addRow(["Includes", report.includes.join(", ")]);
  sheet.addRow([]);

  if (report.tiles.length) {
    bar(sheet, "Key figures");
    header(sheet, ["Card", "Value", "Detail"]);
    for (const tile of report.tiles) sheet.addRow([tile.label, tile.figure, tile.detail]);
    sheet.addRow([]);
  }
  report.sections.forEach((section, index) => {
    bar(sheet, `${index + 1}. ${section.title}`);
    if (section.subtitle) sheet.addRow([section.subtitle]).font = { italic: true, color: { argb: "FF71717A" } };
    for (const remark of section.remarks) sheet.addRow([remark]).font = { color: { argb: "FF92400E" } };
    if (section.metrics.length) {
      header(sheet, ["Particulars", "This period", "Previous period", "Change", "% change"]);
      section.metrics.forEach((m) => metricRow(sheet, m));
    }
    for (const table of section.tables) {
      sheet.addRow([]);
      sheet.addRow([table.asOf ? `${table.title} (as of ${report.generatedAt.slice(0, 10)})` : table.title]).font = { bold: true };
      header(sheet, table.columns);
      for (const cells of table.rows) {
        const row = sheet.addRow(cells.map(safe));
        row.eachCell((cell, i) => { if (i > 1) cell.alignment = { horizontal: "right" }; if (typeof cell.value === "number") cell.numFmt = "#,##0"; });
      }
    }
    sheet.addRow([]);
  });
  bar(sheet, "Notes to the report");
  report.notes.forEach((note, i) => sheet.addRow([`${i + 1}. ${note}`]));
  sheet.addRow([]);
  sheet.addRow(["Prepared by", report.preparedBy]);
  return new Uint8Array((await book.xlsx.writeBuffer()) as ArrayBuffer);
}

