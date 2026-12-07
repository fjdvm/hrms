import type { AllowedValues } from "./allowed-values";
import { EMPLOYEE_COLUMNS } from "./columns";
import { workbookBytes } from "./workbook";

export const TEMPLATE_FILE_NAME = "employee-import-template.xlsx";

/**
 * The template HR fills in: an "Employees" sheet with the exact headings and one clearly fake example row, and a "Notes" sheet with the
 * allowed branches, positions, statuses and shifts as HRMS holds them now. Built on demand from HRMS data and never stored.
 */
export function buildTemplate(allowed: AllowedValues, statuses: readonly string[]): Uint8Array {
  const columns = [allowed.branches, allowed.positions, statuses, allowed.shifts.map((shift) => shift.label)];
  const height = Math.max(...columns.map((list) => list.length));
  const notes = [
    ["Branch", "Position", "Status", "Shift"],
    ...Array.from({ length: height }, (_, index) => columns.map((list) => list[index] ?? "")),
    [],
    ["The second row of the Employees sheet is an example: delete it before you upload. Dates are written YYYY-MM-DD. A start date cannot be in the future. A Probationary row needs a probation end date. Phone is 09XXXXXXXXX or +639XXXXXXXXX. Biometric ID is digits only. Government numbers, bank details, addresses and emergency contacts are not part of this file."],
  ].map((row) => row.map(String));
  return workbookBytes([
    { name: "Employees", rows: [EMPLOYEE_COLUMNS.map((column) => column.label), EMPLOYEE_COLUMNS.map((column) => column.example)], widths: EMPLOYEE_COLUMNS.map(() => 24) },
    { name: "Notes", rows: notes, widths: [28, 34, 16, 36] },
  ]);
}
