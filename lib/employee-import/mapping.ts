import { IMPORT_COLUMNS, type ImportKey } from "./headings";

/** Which file column holds each template column, by position; -1 where the file has none. */
export type EmployeeMapping = Record<ImportKey, number>;

/** The columns HR can map, in the dialog's order. Required ones are the ones every row needs (the rest may be left out of the file). */
const REQUIRED = new Set<ImportKey>(["employeeNumber", "firstName", "lastName", "email", "branch", "position", "status", "startDate"]);
export const EMPLOYEE_USES = IMPORT_COLUMNS.map(({ key, heading }) => ({ key, label: heading, required: REQUIRED.has(key) }));

/** A mapping the dialog or a stored row sent, checked: whole numbers inside the table (or -1 for none), every required column present, no column used twice. Null when it is not usable. */
export function checkEmployeeMapping(value: unknown, columnCount: number): EmployeeMapping | null {
  if (!value || typeof value !== "object") return null;
  const given = value as Record<string, unknown>;
  const mapping = {} as EmployeeMapping;
  const used = new Set<number>();
  for (const { key } of IMPORT_COLUMNS) {
    const column = given[key] ?? -1;
    if (typeof column !== "number" || !Number.isInteger(column) || column < -1 || column >= columnCount) return null;
    if (column === -1 && REQUIRED.has(key)) return null;
    if (column !== -1) { if (used.has(column)) return null; used.add(column); }
    mapping[key] = column;
  }
  return mapping;
}

const PATTERNS: readonly [ImportKey, RegExp][] = [
  ["biometricId", /biometric|fingerprint|scanner|device ?id/],
  ["probationEndDate", /probation/],
  ["employeeNumber", /^(employee|emp|staff)\b.*(no|num|number|id|code|#)|^(id|no|number|code)$/],
  ["firstName", /first|given/], ["middleName", /middle/], ["lastName", /last|surname|family/],
  ["email", /e-?mail/], ["phone", /phone|mobile|cell|contact (no|number)/],
  ["branch", /branch|store|location/], ["position", /position|job ?title|designation|\brole\b/],
  ["status", /status/], ["startDate", /start|hire|joined|date employed/], ["shift", /shift|schedule|hours/],
];

/** A starting point from the headings, only where one heading clearly names a column. HR still confirms; nothing is applied without Continue. */
export function suggestEmployeeMapping(headers: readonly string[]): Partial<EmployeeMapping> {
  const lower = headers.map((heading) => heading.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toLowerCase());
  const taken = new Set<number>();
  const suggested: Partial<EmployeeMapping> = {};
  for (const [key, pattern] of PATTERNS) {
    const at = lower.findIndex((heading, index) => !taken.has(index) && pattern.test(heading));
    if (at !== -1) { taken.add(at); suggested[key] = at; }
  }
  return suggested;
}

/** What each file column is used as, by position: a template column's key, or "" to ignore it. Starts from a remembered or suggested mapping. */
export function usesFromMapping(count: number, mapping: Partial<EmployeeMapping>): (ImportKey | "")[] {
  const uses: (ImportKey | "")[] = Array.from({ length: count }, () => "");
  for (const { key } of IMPORT_COLUMNS) {
    const column = mapping[key];
    if (typeof column === "number" && column >= 0 && column < count && uses[column] === "") uses[column] = key;
  }
  return uses;
}

/** The mapping the picks make, or null while a required column has no file column. */
export function mappingFromUses(uses: readonly string[]): EmployeeMapping | null {
  const mapping = {} as EmployeeMapping;
  for (const { key } of IMPORT_COLUMNS) mapping[key] = uses.indexOf(key);
  return checkEmployeeMapping(mapping, uses.length);
}
