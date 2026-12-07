import { matchKey } from "../validators/text";

/** The template's columns, in order. A file must carry every one of these headings (a different spelling goes through column mapping, ticket #645). */
export const IMPORT_COLUMNS = [
  { key: "employeeNumber", heading: "Employee number" }, { key: "firstName", heading: "First name" }, { key: "middleName", heading: "Middle name" },
  { key: "lastName", heading: "Last name" }, { key: "email", heading: "Email" }, { key: "phone", heading: "Phone" }, { key: "branch", heading: "Branch" },
  { key: "position", heading: "Position" }, { key: "status", heading: "Status" }, { key: "startDate", heading: "Start date" },
  { key: "probationEndDate", heading: "Probation end date" }, { key: "biometricId", heading: "Biometric ID" }, { key: "shift", heading: "Shift" },
] as const;
export type ImportKey = (typeof IMPORT_COLUMNS)[number]["key"];
export type RawRow = Record<ImportKey, string>;

/** The template's one example row. Its number is reserved: a file that still has this row is told to delete it, so it can never be created. */
export const EXAMPLE_NUMBER = "EXAMPLE-DELETE-ME";
export const EXAMPLE_ROW: RawRow = {
  employeeNumber: EXAMPLE_NUMBER, firstName: "Example", middleName: "", lastName: "Person", email: "example@example.com", phone: "09170000000", branch: "Example branch",
  position: "Example position", status: "Probationary", startDate: "2024-01-15", probationEndDate: "2024-07-15", biometricId: "", shift: "Mon-Fri 08:00-17:00",
};

/** The most rows one import reads; larger than any real staff list. */
export const MAX_IMPORT_ROWS = 2000;

/** Which file column holds each template column, matched by heading ignoring case and extra spaces; the headings that are missing when it is not a template file. */
export function locateColumns(headers: readonly string[]): { at: Record<ImportKey, number> } | { missing: string[] } {
  const found = new Map(headers.map((heading, index) => [matchKey(heading), index]));
  const missing = IMPORT_COLUMNS.filter(({ heading }) => !found.has(matchKey(heading))).map(({ heading }) => heading);
  if (missing.length > 0) return { missing };
  return { at: Object.fromEntries(IMPORT_COLUMNS.map(({ key, heading }) => [key, found.get(matchKey(heading))!])) as Record<ImportKey, number> };
}

export const rowsOf = (cells: readonly (readonly string[])[], at: Record<ImportKey, number>): RawRow[] =>
  cells.map((row) => Object.fromEntries(IMPORT_COLUMNS.map(({ key }) => [key, row[at[key]] ?? ""])) as RawRow);
