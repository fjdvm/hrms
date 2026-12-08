import type { FileProblem } from "../attendance-import/file-messages";

export type EmployeeImportProblem = FileProblem | "not-template" | "mapping-invalid" | "no-rows" | "too-many-rows" | "nothing-ready" | "name-invalid";

/** What HR reads when the file itself cannot be used. Plain words; nothing was created in any of these cases. */
export const EMPLOYEE_IMPORT_MESSAGES: Record<EmployeeImportProblem, string> = {
  "not-template": "This is not the Employee template: some columns are missing. Nothing was imported.",
  "mapping-invalid": "These column choices cannot be used. Pick a column for every required field, each only once.",
  "no-rows": "The file has no Employees in it. Nothing was imported.",
  "too-many-rows": "The file has too many rows for one import. Split it into smaller files.",
  "nothing-ready": "No row in this file can be imported, so nothing was created. Check the rejected rows in the preview.",
  "name-invalid": "The file name is not valid. Rename the file and try again.",
  malware: "This file was blocked because the safety check found a problem in it. Nothing was imported.",
  rejected: "This file is not a valid spreadsheet, so it was not imported.",
  unreadable: "This spreadsheet could not be read. Nothing was imported.",
  "not-scanner": "This file could not be read as a table. Nothing was imported.",
  "scanner-unavailable": "The file safety check is not available right now, so the file was not read. Nothing was imported. Please try again in a few minutes.",
  unavailable: "HRMS could not reach file storage or the database. Nothing was imported. Please try again in a moment.",
  "too-large": "This file is over 25 MB. Split it into smaller files.",
  "wrong-type": "Choose the template as an .xls, .xlsx or .csv file.",
};
