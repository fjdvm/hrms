/** What HR reads when file-storage refuses the file or cannot check it. Plain words; the reason codes are file-storage's own. */
export type FileProblem = "rejected" | "malware" | "unreadable" | "not-scanner" | "scanner-unavailable" | "unavailable" | "too-large" | "wrong-type";

export type ImportProblem = FileProblem | "unlinked-remaining" | "no-usable-rows" | "link-taken" | "link-unavailable" | "choices-invalid" | "name-invalid" | "mapping-invalid";

export const FILE_MESSAGES: Record<ImportProblem, string> = {
  "unlinked-remaining": "Some Biometric IDs in the file are not linked yet. Link them, or choose to skip their rows.",
  "no-usable-rows": "No rows in this file can be imported, so nothing was saved. Check the rejected rows in the preview.",
  "link-taken": "One of those Biometric IDs already belongs to another Employee. Nothing was saved. Reload and review the links.",
  "link-unavailable": "One of the chosen Employees already has a Biometric ID, so nothing was saved. Reload and review the links.",
  "choices-invalid": "The links chosen do not match this file any more. Close the dialog and start the import again.",
  "mapping-invalid": "The columns chosen do not fit this file, or no row has a valid date. Check the mapping and try again.",
  "name-invalid": "The file name is not valid. Rename the file and try again.",
  malware: "This file was blocked because the safety check found a problem in it. Nothing was imported. Export the report from the scanner again.",
  rejected: "This file is not a valid spreadsheet, so it was not imported. Export the report from the scanner again.",
  unreadable: "This spreadsheet could not be read. Export the report from the scanner again.",
  "not-scanner": "This does not look like the scanner's report: there is no Attendance Logs sheet with a period and people. Nothing was imported.",
  "scanner-unavailable": "The file safety check is not available right now, so the file was not read. Nothing was imported. Please try again in a few minutes.",
  unavailable: "HRMS could not reach file storage or the database. Nothing was imported. Please try again in a moment.",
  "too-large": "This file is over 25 MB. Export a shorter period from the scanner.",
  "wrong-type": "Choose the scanner's report as an .xls, .xlsx or .csv file.",
};

/** file-storage's 422 reasons that mean the file itself is wrong; `malware` has its own message. */
export function problemForReason(reason: string | undefined): FileProblem {
  return reason === "malware" ? "malware" : "rejected";
}

export const MAX_FILE_BYTES = 25 * 1024 * 1024;
export const FILE_TYPES: Record<string, string> = {
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  csv: "text/csv",
};

/** The content type to declare for a file name, or null when it is not one of the three types. The extension decides, not the browser's guess. */
export function contentTypeFor(fileName: string): string | null {
  const extension = /\.([a-z0-9]+)$/i.exec(fileName)?.[1].toLowerCase();
  return extension ? FILE_TYPES[extension] ?? null : null;
}
