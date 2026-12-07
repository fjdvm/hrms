import * as XLSX from "@e965/xlsx";
import { safeText } from "../payroll-export/file";
import { EXAMPLE_ROW, IMPORT_COLUMNS } from "./headings";
import { IMPORT_STATUSES, type Known } from "./rules";
import { shiftText } from "./shift";
import type { WorkSchedule } from "../work-schedule";

export const TEMPLATE_NAME = "employee-import-template.xlsx";
export const TEMPLATE_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export const EMPLOYEES_SHEET = "Employees";
export const NOTES_SHEET = "Notes";

const RULES: readonly (readonly [string, string])[] = [
  ["Employee number", "Required. Letters, digits and dashes, up to 30. Must not already exist in HRMS."],
  ["Names", "First and last name are required. Middle name is optional."],
  ["Email", "Required."],
  ["Phone", "Optional."],
  ["Start date", "Required. Written like 2026-03-16. Not in the future."],
  ["Probation end date", "Optional. Written like 2026-09-16. Not before the start date."],
  ["Biometric ID", "Optional. Digits only, up to 12. Must not be used by anyone else in HRMS or twice in the file."],
  ["Shift", "Optional. Days then times on the 24-hour clock, like Mon-Fri 08:00-17:00 or Mon, Wed, Fri 06:00-14:00."],
];

/**
 * The template as an Excel file: the Employees sheet (the exact headings and one clearly fake example row) and the Notes sheet (the values HRMS
 * allows right now, read when it is built). Nothing here is a real person, and the example row is rejected if it is uploaded as it is.
 */
export function templateFile(known: Pick<Known, "branches" | "positions">, shifts: readonly WorkSchedule[]): { body: Uint8Array; type: string; name: string } {
  const sheet = XLSX.utils.aoa_to_sheet([IMPORT_COLUMNS.map(({ heading }) => heading), IMPORT_COLUMNS.map(({ key }) => EXAMPLE_ROW[key])]);
  const notes: string[][] = [["Column", "Allowed values and how to write them"], ...RULES.map(([label, text]) => [label, text])];
  notes.push(["Status", IMPORT_STATUSES.join(", ")]);
  for (const branch of known.branches) notes.push(["Branch", safeText(branch)]);
  for (const position of known.positions) notes.push(["Position", safeText(position)]);
  for (const shift of shifts) notes.push(["Shift in use", shiftText(shift)]);
  notes.push(["Example row", "The second row of the Employees sheet is an example. Delete it before importing; a file that still has it is told so."]);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, EMPLOYEES_SHEET);
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(notes), NOTES_SHEET);
  return { body: new Uint8Array(XLSX.write(book, { type: "array", bookType: "xlsx" }) as ArrayBuffer), type: TEMPLATE_TYPE, name: TEMPLATE_NAME };
}
