import { contentTypeFor, MAX_FILE_BYTES } from "../attendance-import/file-messages";
import { gatewayImportFiles, type ImportFiles } from "../attendance-import/files";
import { readSheets, UnreadableFile } from "../attendance-import/sheet-reader";
import { readTable, type Table } from "../attendance-import/table-reader";
import { database, type Database } from "../database";
import { WORKING_STATUSES } from "../employee-fields";
import { manilaToday } from "../interview-form";
import { accessFor } from "../portal/access";
import { cleanText } from "../validators/text";
import { readAllowedValues, readTaken } from "./allowed-values";
import { applyMapping, checkMapping, signatureOf, suggestMapping, templateMapping, type EmployeeMapping, type RawRow } from "./columns";
import { createEmployees } from "./create";
import { rememberedMapping, rememberMapping } from "./mapping-store";
import { MAX_IMPORT_ROWS, type EmployeeImportProblem } from "./messages";
import { buildRejectedRows } from "./rejected-rows";
import { checkRows, type Checked, type Rejection } from "./row-rules";
import { recordImportSummary } from "./summary-audit";
import { buildTemplate } from "./template";

export const EMPLOYEE_MODULE = "Employee Information";
/** How many rejected rows the preview lists; the counts and the downloadable file cover all of them. */
export const REJECTIONS_SHOWN = 100;

/** Why an import call was refused: `validation` carries the problem HR reads (see messages). */
export class EmployeeImportError extends Error {
  constructor(public readonly reason: "denied" | "invalid" | "unavailable" | "validation", public readonly problem?: EmployeeImportProblem) {
    super(`Employee import: ${reason}`);
  }
}

export type Preview = {
  rowsInFile: number; ready: number; rejected: number; withoutBiometricId: number;
  rejections: { rowNumber: number; reasons: string[] }[];
  /** How many rejected rows the list above leaves out. */
  more: number;
};
/** What HR sees to match the columns of a file whose headings differ from the template. */
export type ColumnsStep = { headers: string[]; sample: string[][]; rowCount: number; mapping: EmployeeMapping; remembered: boolean };
export type Opened = { kind: "preview"; preview: Preview; mapping: EmployeeMapping } | { kind: "columns"; columns: ColumnsStep };
/** The result: counts, and the rejected rows as a .xlsx (base64) when there are any. Nothing in it is kept by HRMS. */
export type ImportResult = { created: number; rejected: number; withoutBiometricId: number; rejectedFile: string | null };

const toPreview = (rowsInFile: number, checked: Checked): Preview => ({
  rowsInFile, ready: checked.ready.length, rejected: checked.rejected.length, withoutBiometricId: checked.withoutBiometricId,
  rejections: checked.rejected.slice(0, REJECTIONS_SHOWN).map(({ rowNumber, reasons }) => ({ rowNumber, reasons })), more: Math.max(0, checked.rejected.length - REJECTIONS_SHOWN),
});

/**
 * Importing existing employees from a spreadsheet. The Staff member must hold Employee Information, checked with the Portal on every call.
 * The file travels browser to file-storage (checked for type and malware there), is read here to rows, and is deleted once the import is
 * saved. Every step re-reads the file and re-applies every rule, so a preview is never trusted at save time. Only counts and the Staff
 * member's name leave this module as an Audit Event; nothing from the file is logged.
 */
export function employeeImportFor(sessionHandle: string | undefined, db: Database = database, files: ImportFiles = gatewayImportFiles(), now: () => number = Date.now) {
  async function authorise() {
    const access = await accessFor(sessionHandle).check(EMPLOYEE_MODULE);
    if (access.decision !== "allowed") throw new EmployeeImportError(access.decision === "unavailable" ? "unavailable" : access.decision);
    return access.staff;
  }
  const guard = <T>(work: Promise<T>) => work.catch((error: unknown) => {
    if (error instanceof EmployeeImportError) throw error;
    throw new EmployeeImportError("unavailable");
  });
  const refuse = (problem: EmployeeImportProblem): never => { throw new EmployeeImportError("validation", problem); };

  /** The file's first table, read in memory. Anything that is not a spreadsheet with a table in it is a problem HR reads. */
  async function tableOf(fileId: string): Promise<Table> {
    if (typeof fileId !== "string" || fileId.length > 100) return refuse("no-table");
    const bytes = await files.read(fileId);
    if (!bytes) return refuse("no-table");
    try {
      const table = readTable(readSheets(bytes));
      if (!table) return refuse("no-table");
      if (table.rows.length > MAX_IMPORT_ROWS) return refuse("too-many-rows");
      return table;
    } catch (error) {
      if (error instanceof UnreadableFile) return refuse("unreadable");
      throw error;
    }
  }

  /** Every rule applied to the rows through the mapping: what is ready, what is rejected and why. */
  async function analyse(rows: readonly RawRow[]): Promise<Checked> {
    const [allowed, taken] = await Promise.all([readAllowedValues(db), readTaken(db)]);
    return checkRows(rows, allowed, taken, manilaToday(now()));
  }

  async function columnsStep(table: Table): Promise<ColumnsStep> {
    const saved = await rememberedMapping(db, signatureOf(table.headers), table.headers.length);
    return { headers: table.headers, sample: table.rows.slice(0, 3), rowCount: table.rows.length, mapping: saved ?? suggestMapping(table.headers), remembered: saved !== null };
  }

  return {
    /** The template, built from what HRMS holds now. Needs Employee Information like every other step. */
    template: () => guard((async () => {
      await authorise();
      return buildTemplate(await readAllowedValues(db), WORKING_STATUSES);
    })()),

    /** Step 1: an upload address for the file. The browser then PUTs the bytes straight to it. */
    start: (input: { fileName: string; size: number }) => guard((async () => {
      await authorise();
      const contentType = typeof input?.fileName === "string" ? contentTypeFor(input.fileName) : null;
      if (!contentType) return refuse("wrong-type");
      if (!Number.isInteger(input.size) || input.size < 1 || input.size > MAX_FILE_BYTES) return refuse("too-large");
      return files.requestUpload({ filename: cleanText(input.fileName).slice(0, 255), contentType, size: input.size });
    })()),

    /**
     * Step 2: file-storage checks the file; if it is safe, it is read. A file with the template's headings, or headings whose mapping HR
     * remembered, goes straight to its preview. Any other table comes back as its columns to match. Nothing is created.
     */
    open: (fileId: string) => guard((async (): Promise<Opened> => {
      await authorise();
      const problem = await files.confirm(fileId);
      if (problem) return refuse(problem);
      const table = await tableOf(fileId);
      const columns = await columnsStep(table);
      const mapping = templateMapping(table.headers) ?? (columns.remembered ? checkMapping(columns.mapping, table.headers.length) : null);
      if (!mapping) return { kind: "columns", columns };
      return { kind: "preview", mapping, preview: toPreview(table.rows.length, await analyse(applyMapping(table, mapping))) };
    })()),

    /** The preview again through HR's column mapping. Saves nothing. */
    preview: (fileId: string, rawMapping: unknown) => guard((async (): Promise<Preview> => {
      await authorise();
      const table = await tableOf(fileId);
      const mapping = checkMapping(rawMapping, table.headers.length);
      if (!mapping) return refuse("mapping-invalid");
      return toPreview(table.rows.length, await analyse(applyMapping(table, mapping)));
    })()),

    /**
     * Confirm: creates only the ready rows, each on its own, then sends the one summary event and deletes the file. A row that fails is
     * counted as rejected and the rest still go ahead. The result carries the rejected rows as a file to fix and upload again.
     */
    save: (fileId: string, rawMapping: unknown, remember = false) => guard((async (): Promise<ImportResult> => {
      const staff = await authorise();
      const table = await tableOf(fileId);
      const mapping = checkMapping(rawMapping, table.headers.length);
      if (!mapping) return refuse("mapping-invalid");
      const raw = applyMapping(table, mapping);
      const checked = await analyse(raw);
      if (checked.ready.length === 0) return refuse("no-ready-rows");
      const outcome = await createEmployees(db, staff.name, checked.ready);
      const failed = new Set(outcome.failed.map((item) => item.rowNumber));
      const rejected: Rejection[] = [
        ...checked.rejected,
        ...outcome.failed.map((item) => ({ rowNumber: item.rowNumber, reasons: [item.reason], values: raw[item.rowNumber - 1].values })),
      ].sort((a, b) => a.rowNumber - b.rowNumber);
      const withoutBiometricId = checked.ready.filter((row) => !failed.has(row.rowNumber) && !row.biometricId).length;
      await recordImportSummary(db, staff, { ready: checked.ready.length, created: outcome.created, rejected: rejected.length }).catch(() => undefined);
      if (remember === true) await rememberMapping(db, staff, signatureOf(table.headers), mapping).catch(() => undefined);
      await files.remove(fileId).catch(() => undefined);
      return {
        created: outcome.created, rejected: rejected.length, withoutBiometricId,
        rejectedFile: rejected.length > 0 ? Buffer.from(buildRejectedRows(rejected)).toString("base64") : null,
      };
    })()),
  };
}
