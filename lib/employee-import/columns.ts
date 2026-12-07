import { signatureOf } from "../attendance-import/column-mapping";
import type { Table } from "../attendance-import/table-reader";

/** The columns of the employee file, in the order of the template. Government numbers, bank details, addresses and emergency contacts are never columns. */
export const EMPLOYEE_COLUMNS = [
  { key: "employeeNumber", label: "Employee number", required: true, example: "EXAMPLE-0001", match: /(employee|emp\.?) ?(no|num|number|id)\b|^id$/ },
  { key: "firstName", label: "First name", required: true, example: "Sample", match: /first ?name|given/ },
  { key: "middleName", label: "Middle name", required: false, example: "", match: /middle/ },
  { key: "lastName", label: "Last name", required: true, example: "Person", match: /last ?name|surname|family/ },
  { key: "email", label: "Email", required: true, example: "sample.person@example.com", match: /e-?mail/ },
  { key: "phone", label: "Phone", required: false, example: "09170000000", match: /phone|mobile|contact ?(no|number)/ },
  { key: "branch", label: "Branch", required: true, example: "(a branch from the Notes sheet)", match: /branch|store|location/ },
  { key: "position", label: "Position", required: true, example: "(a position from the Notes sheet)", match: /position|job ?title|role|designation/ },
  { key: "status", label: "Status", required: true, example: "Regular", match: /status/ },
  { key: "startDate", label: "Start date", required: true, example: "2024-01-15", match: /start|date hired|hire date|date of hire/ },
  { key: "probationEndDate", label: "Probation end date", required: false, example: "", match: /probation/ },
  { key: "biometricId", label: "Biometric ID", required: false, example: "", match: /biometric|device ?id|scanner/ },
  { key: "shift", label: "Shift", required: true, example: "(a shift from the Notes sheet)", match: /shift|schedule/ },
] as const;

export type ColumnKey = (typeof EMPLOYEE_COLUMNS)[number]["key"];
/** Which column of the file (by position) means what; null for a column the file does not have. */
export type EmployeeMapping = Record<ColumnKey, number | null>;
export type RawRow = { rowNumber: number; values: Record<ColumnKey, string> };

/** The two extra headings of the rejected-rows file; a file that has them is still the template. */
export const ROW_HEADING = "Row in your file";
export const REASON_HEADING = "Why it was rejected";
export const COLUMN_KEYS = EMPLOYEE_COLUMNS.map((column) => column.key);
export { signatureOf };

const squash = (heading: string) => heading.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

/** The mapping when the file's headings are exactly the template's (ignoring case and spacing), so HR is not asked anything. Null when any heading differs. */
export function templateMapping(headers: readonly string[]): EmployeeMapping | null {
  const mapping = Object.fromEntries(COLUMN_KEYS.map((key) => [key, null])) as EmployeeMapping;
  const labels = new Map<string, ColumnKey>(EMPLOYEE_COLUMNS.map((column) => [squash(column.label), column.key]));
  let found = 0;
  const extra = new Set([squash(ROW_HEADING), squash(REASON_HEADING)]);
  let ignored = 0;
  for (const [index, heading] of headers.entries()) {
    if (extra.has(squash(heading))) { ignored += 1; continue; }
    const key = labels.get(squash(heading));
    if (!key || mapping[key] !== null) return null;
    mapping[key] = index;
    found += 1;
  }
  return found + ignored === headers.length && checkMapping(mapping, headers.length) ? mapping : null;
}

/** A starting point from the headings, only where one heading clearly names a column. HR still confirms; nothing is applied without Continue. */
export function suggestMapping(headers: readonly string[]): EmployeeMapping {
  const mapping = Object.fromEntries(COLUMN_KEYS.map((key) => [key, null])) as EmployeeMapping;
  const taken = new Set<number>();
  for (const column of EMPLOYEE_COLUMNS) {
    const index = headers.findIndex((heading, at) => !taken.has(at) && column.match.test(squash(heading)));
    if (index !== -1) { mapping[column.key] = index; taken.add(index); }
  }
  return mapping;
}

/** A mapping HR or a stored row sent, checked: whole numbers inside the table, every required column present, no column used twice. Null when it is not usable. */
export function checkMapping(value: unknown, columnCount: number): EmployeeMapping | null {
  if (!value || typeof value !== "object") return null;
  const given = value as Record<string, unknown>;
  const mapping = {} as EmployeeMapping;
  const used = new Set<number>();
  for (const column of EMPLOYEE_COLUMNS) {
    const item = given[column.key];
    if (item === null || item === undefined) {
      if (column.required) return null;
      mapping[column.key] = null;
      continue;
    }
    if (typeof item !== "number" || !Number.isInteger(item) || item < 0 || item >= columnCount || used.has(item)) return null;
    used.add(item);
    mapping[column.key] = item;
  }
  return mapping;
}

/** The table's rows through the mapping, as text. Row numbers count the rows under the headings, from 1, the way HR sees them in the file. */
export function applyMapping(table: Table, mapping: EmployeeMapping): RawRow[] {
  return table.rows.map((row, index) => ({
    rowNumber: index + 1,
    values: Object.fromEntries(COLUMN_KEYS.map((key) => [key, mapping[key] === null ? "" : (row[mapping[key]!] ?? "").trim()])) as Record<ColumnKey, string>,
  }));
}
