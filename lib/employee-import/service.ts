import { contentTypeFor, MAX_FILE_BYTES } from "../attendance-import/file-messages";
import { gatewayImportFiles, type ImportFiles } from "../attendance-import/files";
import { readSheets, UnreadableFile } from "../attendance-import/sheet-reader";
import { readTable, type Table } from "../attendance-import/table-reader";
import { signatureOf } from "../attendance-import/column-mapping";
import { database, type Database } from "../database";
import { accessFor } from "../portal/access";
import { cleanText } from "../validators/text";
import { createEmployees, IMPORT_MODULE, recordImportSummary } from "./create";
import { locateColumns, MAX_IMPORT_ROWS, rowsOf } from "./headings";
import { readKnown, readShifts } from "./known";
import { checkEmployeeMapping, suggestEmployeeMapping, type EmployeeMapping } from "./mapping";
import { rememberedEmployeeMapping, rememberEmployeeMapping } from "./mapping-store";
import type { EmployeeImportProblem } from "./messages";
import { rejectedRowsFile, parseRejectedRows } from "./rejected-file";
import { checkRows, type Checked, type RejectedRow, type Rejection } from "./rules";
import { templateFile } from "./template";

/** Why an import call was refused: `validation` carries the problem HR reads (see messages). */
export class EmployeeImportError extends Error {
  constructor(public readonly reason: "denied" | "invalid" | "unavailable" | "validation", public readonly problem?: EmployeeImportProblem, public readonly missing: string[] = []) {
    super(`Employee import: ${reason}`);
  }
}

/** The most rejected rows listed; the counts always cover all of them. */
export const REJECTED_SHOWN = 100;
export type Preview = { total: number; ready: number; rejected: number; withoutBiometricId: number; rejectedList: Rejection[]; rejectedRows: RejectedRow[] };
export type ImportResult = { created: number; rejected: number; total: number; withoutBiometricId: number; rejectedRows: RejectedRow[] };
/** What HR sees to map the columns of a file that is not the template: the headings, a few example rows, and a mapping to start from. */
export type ColumnsStep = { headers: string[]; sample: string[][]; rowCount: number; mapping: Partial<EmployeeMapping> };
/** What opening a file gives: the preview (with the remembered mapping that was applied, which later calls must send again), or the columns to map. */
export type Opened = { kind: "preview"; preview: Preview; mapping?: EmployeeMapping } | { kind: "columns"; columns: ColumnsStep };
export const FAILED_TO_SAVE = "Could not be saved: the employee number or Biometric ID was taken a moment ago.";

const previewOf = (checked: Checked): Preview => ({
  total: checked.total, ready: checked.ready.length, rejected: checked.rejected.length, withoutBiometricId: checked.withoutBiometricId, rejectedList: checked.rejected.slice(0, REJECTED_SHOWN).map(({ line, reason }) => ({ line, reason })), rejectedRows: checked.rejected,
});

/**
 * Importing Employees from the template. The Staff member must hold Employee Information, checked with the Portal on every call. The file
 * travels browser to file-storage (type and malware checked there), is read here, and is deleted once the import is done. Confirming reads
 * the file again and applies every rule again, so a preview is never trusted: nothing is created before it.
 */
export function employeeImportFor(sessionHandle: string | undefined, db: Database = database, files: ImportFiles = gatewayImportFiles()) {
  async function authorise() {
    const access = await accessFor(sessionHandle).check(IMPORT_MODULE);
    if (access.decision !== "allowed") throw new EmployeeImportError(access.decision === "unavailable" ? "unavailable" : access.decision);
    return access.staff;
  }
  const guard = <T>(work: Promise<T>) => work.catch((error: unknown) => {
    if (error instanceof EmployeeImportError) throw error;
    throw new EmployeeImportError("unavailable");
  });

  /** The file's table, or the problem with the file as a whole. */
  async function tableOf(fileId: string): Promise<Table> {
    if (typeof fileId !== "string" || fileId.length > 100) throw new EmployeeImportError("validation", "unreadable");
    const bytes = await files.read(fileId);
    if (!bytes) throw new EmployeeImportError("validation", "unreadable");
    let table;
    try {
      table = readTable(readSheets(bytes));
    } catch (error) {
      if (error instanceof UnreadableFile) throw new EmployeeImportError("validation", "unreadable");
      throw error;
    }
    if (!table) throw new EmployeeImportError("validation", "no-rows");
    if (table.rows.length > MAX_IMPORT_ROWS) throw new EmployeeImportError("validation", "too-many-rows");
    return table;
  }
  const checkTable = async (table: Table, at: EmployeeMapping): Promise<Checked> => checkRows(rowsOf(table.rows, at), await readKnown(db));

  /** The table's rows checked: a file with the template's headings is read as it is; any other goes through HR's mapping (null for the template). */
  async function checked(fileId: string, rawMapping?: unknown): Promise<{ checked: Checked; table: Table; mapped: EmployeeMapping | null }> {
    const table = await tableOf(fileId);
    const located = locateColumns(table.headers);
    if ("at" in located) return { checked: await checkTable(table, located.at), table, mapped: null };
    const mapping = checkEmployeeMapping(rawMapping, table.headers.length);
    if (!mapping) throw new EmployeeImportError("validation", rawMapping ? "mapping-invalid" : "not-template", located.missing);
    return { checked: await checkTable(table, mapping), table, mapped: mapping };
  }

  return {
    /** The template, built now from what HRMS allows at this moment. Nothing is stored. */
    template: () => guard((async () => {
      await authorise();
      return templateFile(await readKnown(db), await readShifts(db));
    })()),

    /** The rejected rows as an Excel file, built now from the rows the dialog holds. Nothing is stored. */
    rejectedFile: (input: unknown) => guard((async () => {
      await authorise();
      const rows = parseRejectedRows(input);
      if (!rows) throw new EmployeeImportError("validation", "unreadable");
      return rejectedRowsFile(rows);
    })()),

    /** Step 1: an upload address for the file. The browser then PUTs the bytes straight to it. */
    start: (input: { fileName: string; size: number }) => guard((async () => {
      await authorise();
      const contentType = typeof input?.fileName === "string" ? contentTypeFor(input.fileName) : null;
      if (!contentType) throw new EmployeeImportError("validation", "wrong-type");
      if (!Number.isInteger(input.size) || input.size < 1 || input.size > MAX_FILE_BYTES) throw new EmployeeImportError("validation", "too-large");
      return files.requestUpload({ filename: cleanText(input.fileName).slice(0, 255), contentType, size: input.size });
    })()),

    /** Step 2: file-storage checks the file; if it is safe it is read. The template (or a file whose headings have a remembered mapping) goes to the preview; any other file comes back as its columns to map. Creates nothing. */
    open: (fileId: string) => guard((async (): Promise<Opened> => {
      await authorise();
      const problem = await files.confirm(fileId);
      if (problem) throw new EmployeeImportError("validation", problem);
      const table = await tableOf(fileId);
      const located = locateColumns(table.headers);
      if ("at" in located) return { kind: "preview", preview: previewOf(await checkTable(table, located.at)) };
      const saved = await rememberedEmployeeMapping(db, signatureOf(table.headers), table.headers.length);
      if (saved) return { kind: "preview", mapping: saved, preview: previewOf(await checkTable(table, saved)) };
      return { kind: "columns", columns: { headers: table.headers, sample: table.rows.slice(0, 3), rowCount: table.rows.length, mapping: suggestEmployeeMapping(table.headers) } };
    })()),

    /** The preview again through HR's column mapping. Creates nothing. */
    preview: (fileId: string, mapping: unknown) => guard((async (): Promise<Preview> => {
      await authorise();
      return previewOf((await checked(fileId, mapping)).checked);
    })()),

    /** Step 3: HR confirmed. Reads the file again, creates the Employees that pass (one transaction each), records the summary, deletes the file. */
    confirm: (fileId: string, mapping?: unknown, remember = false) => guard((async (): Promise<ImportResult> => {
      const staff = await authorise();
      const { checked: result, table, mapped } = await checked(fileId, mapping);
      if (result.ready.length === 0) throw new EmployeeImportError("validation", "nothing-ready");
      const { created, failedLines } = await createEmployees(db, staff, result.ready);
      const failed = result.ready.filter((row) => failedLines.includes(row.line)).map((row) => ({ line: row.line, reason: FAILED_TO_SAVE, values: row.raw }));
      const rejectedRows = [...result.rejected, ...failed].sort((a, b) => a.line - b.line);
      await recordImportSummary(db, staff, { ready: result.ready.length, created, rejected: result.rejected.length });
      // Remembering the mapping must never undo or hide an import that is already saved.
      if (mapped && remember === true) await rememberEmployeeMapping(db, staff, signatureOf(table.headers), mapped).catch(() => undefined);
      await files.remove(fileId).catch(() => undefined);
      return { created, rejected: result.total - created, total: result.total, withoutBiometricId: result.ready.filter((row) => !row.biometricId).length, rejectedRows };
    })()),
  };
}
