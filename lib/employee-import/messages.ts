import type { FileProblem } from "../attendance-import/file-messages";

/** Why an employee import was refused, in words HR reads. File problems come from file-storage's own checks. */
export type EmployeeImportProblem = FileProblem | "no-table" | "mapping-invalid" | "no-ready-rows" | "too-many-rows" | "name-invalid";

export const MAX_IMPORT_ROWS = 2000;

export const IMPORT_MESSAGES: Record<EmployeeImportProblem, string> = {
  malware: "This file was blocked because the safety check found a problem in it. Nothing was imported.",
  rejected: "This file is not a valid spreadsheet, so it was not imported.",
  unreadable: "This spreadsheet could not be read. Save it again as .xlsx or .csv and try again.",
  "not-scanner": "This does not look like a table of employees: there is no row of headings with people under it. Nothing was imported.",
  "no-table": "This does not look like a table of employees: there is no row of headings with people under it. Nothing was imported.",
  "scanner-unavailable": "The file safety check is not available right now, so the file was not read. Nothing was imported. Please try again in a few minutes.",
  unavailable: "HRMS could not reach file storage or the database. Nothing was imported. Please try again in a moment.",
  "too-large": "This file is over 25 MB. Split it into smaller files.",
  "wrong-type": "Choose an .xls, .xlsx or .csv file.",
  "mapping-invalid": "The columns chosen do not fit this file. Check that every required column is matched once and try again.",
  "no-ready-rows": "No rows in this file can be created, so nothing was saved. Check the rejected rows in the preview.",
  "too-many-rows": `This file has more than ${MAX_IMPORT_ROWS} rows. Split it into smaller files.`,
  "name-invalid": "The file name is not valid. Rename the file and try again.",
};
