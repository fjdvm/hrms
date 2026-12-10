import { database, type Database } from "../database";
import { WORKING_STATUSES } from "../employee-fields";
import { accessFor } from "../portal/access";
import { ATTENDANCE_MODULE } from "../attendance-page";

/** The Performance Module also imports attendance: its list has an Import attendance button, and the rows only feed its scores. */
const PERFORMANCE_MODULE = "Performance";
import { cleanText, hasControlCharacters } from "../validators/text";
import { analyse, REJECTED_SHOWN, type Analysis, type Decisions, type RejectedDay, type RejectionReason } from "./analyse";
import { contentTypeFor, MAX_FILE_BYTES, type ImportProblem } from "./file-messages";
import { gatewayImportFiles, type ImportFiles } from "./files";
import type { MatchEmployee, UnlinkedPerson } from "./matcher";
import { parseScannerLogs, type ScannerFile } from "./scanner-parser";
import { applyMapping, checkMapping, signatureOf, suggestMapping, type Mapping } from "./column-mapping";
import { rememberedMapping, rememberMapping } from "./mapping-store";
import { readSheets, UnreadableFile, type Sheet } from "./sheet-reader";
import { readTable, type Table } from "./table-reader";
import { LinkRefused, saveLinks, saveRows } from "./write";

/** Why an import call was refused: `validation` carries the problem HR reads (see file-messages). */
export class AttendanceImportError extends Error {
  constructor(public readonly reason: "denied" | "invalid" | "unavailable" | "validation", public readonly problem?: ImportProblem) {
    super(`Attendance import: ${reason}`);
  }
}

export type Review = {
  period: { from: string; to: string };
  people: number;
  linked: number;
  unlinked: UnlinkedPerson[];
  usable: number;
  rejected: number;
  rejectedList: RejectedDay[];
  /** How many rejected days each reason accounts for, over all of them (the list above is cut short). */
  rejectedReasons: { reason: RejectionReason; count: number }[];
  replaces: number;
  openDays: number;
  coverage: { covers: boolean; startsLate: boolean; endsEarly: boolean; rowsFrom: string | null; rowsTo: string | null; expectedFrom: string; expectedTo: string };
};
/** What HR sees to map the columns of a file that is not a scanner export: the headings, a few example rows, and a mapping to start from. */
export type ColumnsStep = { headers: string[]; sample: string[][]; rowCount: number; mapping: Partial<Mapping>; remembered: boolean };
/** The first answer for a file: a scanner export goes straight to its review; any other table needs its columns mapped first. */
export type Opened = { kind: "review"; review: Review; /** The remembered mapping that was applied, for a table; later calls must send it again. */ mapping?: Mapping } | { kind: "columns"; columns: ColumnsStep };
export type SavedSummary = { importId: number; usable: number; rejected: number; replaced: number };

const DEVICE = /^[0-9]{1,12}$/;
const MAX_LINKS = 5000;
function reasonCounts(rejected: readonly RejectedDay[]): { reason: RejectionReason; count: number }[] {
  const counts = new Map<RejectionReason, number>();
  for (const day of rejected) counts.set(day.reason, (counts.get(day.reason) ?? 0) + 1);
  return [...counts].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count);
}
type EmployeeRow = { id: number; employeeNumber: string; name: string; firstName: string | null; biometricId: string | null; status: string };

/**
 * Importing the scanner's report. The Staff member must hold Attendance or Performance, checked with the Portal on every call. The file travels
 * browser to file-storage (checked for type and malware there), is read here to rows, and is deleted once the import is saved. Every
 * step re-reads the file and re-applies HR's decisions, so a preview is never trusted at save time.
 */
export function attendanceImportFor(sessionHandle: string | undefined, db: Database = database, files: ImportFiles = gatewayImportFiles()) {
  async function authorise() {
    const portal = accessFor(sessionHandle);
    let access = await portal.check(ATTENDANCE_MODULE);
    if (access.decision === "denied") access = await portal.check(PERFORMANCE_MODULE);
    if (access.decision !== "allowed") throw new AttendanceImportError(access.decision === "unavailable" ? "unavailable" : access.decision);
    return access.staff;
  }
  const guard = <T>(work: Promise<T>) => work.catch((error: unknown) => {
    if (error instanceof AttendanceImportError || error instanceof LinkRefused) throw error;
    throw new AttendanceImportError("unavailable");
  });

  async function employees(): Promise<(MatchEmployee & { status: string })[]> {
    const { rows } = await db.query<EmployeeRow>(`SELECT id, employee_number AS "employeeNumber", full_name AS name, NULL::text AS "firstName", biometric_id AS "biometricId", status FROM public.hrms_employees ORDER BY id`);
    const working = WORKING_STATUSES as readonly string[];
    return rows.map((row) => ({ ...row, working: working.includes(row.status) }));
  }

  /** The file's sheets, read in memory. Anything that is not a spreadsheet, or is unreadable, is a problem HR reads. */
  async function sheetsOf(fileId: string): Promise<Sheet[]> {
    if (typeof fileId !== "string" || fileId.length > 100) throw new AttendanceImportError("validation", "not-scanner");
    const bytes = await files.read(fileId);
    if (!bytes) throw new AttendanceImportError("validation", "not-scanner");
    try {
      return readSheets(bytes);
    } catch (error) {
      if (error instanceof UnreadableFile) throw new AttendanceImportError("validation", "unreadable");
      throw error;
    }
  }
  const scannerOf = (sheets: Sheet[]): ScannerFile | null => {
    const logs = sheets.find((sheet) => sheet.name.trim().toLowerCase() === "attendance logs") ?? (sheets.length === 1 ? sheets[0] : undefined);
    return logs ? parseScannerLogs(logs.cells) : null;
  };

  /** The file's people and days: the scanner's own layout when it is one, otherwise the table read through HR's mapping. */
  async function parsed(fileId: string, rawMapping?: unknown): Promise<ScannerFile> {
    const sheets = await sheetsOf(fileId);
    const scanner = scannerOf(sheets);
    if (scanner) return scanner;
    const table = readTable(sheets);
    const mapping = table ? checkMapping(rawMapping, table.headers.length) : null;
    const file = table && mapping ? applyMapping(table, mapping) : null;
    if (!file) throw new AttendanceImportError("validation", table && rawMapping ? "mapping-invalid" : "not-scanner");
    return file;
  }

  async function columnsStep(table: Table): Promise<ColumnsStep> {
    const saved = await rememberedMapping(db, signatureOf(table.headers), table.headers.length);
    return { headers: table.headers, sample: table.rows.slice(0, 3), rowCount: table.rows.length, mapping: saved ?? suggestMapping(table.headers), remembered: saved !== null };
  }

  /** Checks HR's choices against the file and the Employees: only numbers the file holds, only working Employees with no ID, no repeats. */
  function checkDecisions(file: ScannerFile, all: readonly MatchEmployee[], raw: unknown): Decisions {
    const input = (raw ?? {}) as { links?: unknown; skipUnlinked?: unknown };
    if (!Array.isArray(input.links) || input.links.length > MAX_LINKS) throw new AttendanceImportError("validation", "choices-invalid");
    const inFile = new Set(file.people.map((person) => person.deviceId));
    const devices = new Set<string>();
    const people = new Set<number>();
    const links = input.links.map((item: unknown) => {
      const { deviceId, employeeId } = (item ?? {}) as { deviceId?: unknown; employeeId?: unknown };
      const employee = all.find((candidate) => candidate.id === employeeId);
      if (typeof deviceId !== "string" || !DEVICE.test(deviceId) || !inFile.has(deviceId) || !employee || !employee.working || employee.biometricId
        || all.some((other) => other.biometricId === deviceId) || devices.has(deviceId) || people.has(employee.id)) throw new AttendanceImportError("validation", "choices-invalid");
      devices.add(deviceId); people.add(employee.id);
      return { deviceId, employeeId: employee.id };
    });
    return { links, skipUnlinked: input.skipUnlinked === true };
  }

  async function review(analysis: Analysis): Promise<Review> {
    const { rows } = analysis.usable.length === 0 ? { rows: [{ n: 0 }] } : await db.query<{ n: number }>(`
      SELECT count(*)::int AS n FROM unnest($1::int[], $2::date[]) AS t(employee_id, date)
      JOIN public.hrms_performance_attendance a ON a.employee_id = t.employee_id AND a.date = t.date`, [analysis.usable.map((row) => row.employeeId), analysis.usable.map((row) => row.date)]);
    const { covers, startsLate, endsEarly, rowsFrom, rowsTo, expectedFrom, expectedTo } = analysis.coverage;
    return {
      period: { from: analysis.file.from, to: analysis.file.to }, people: analysis.file.people,
      linked: analysis.matching.linked.length, unlinked: analysis.matching.unlinked,
      usable: analysis.usable.length, rejected: analysis.rejected.length, rejectedList: analysis.rejected.slice(0, REJECTED_SHOWN), rejectedReasons: reasonCounts(analysis.rejected),
      replaces: rows[0].n, openDays: analysis.openDays, coverage: { covers, startsLate, endsEarly, rowsFrom, rowsTo, expectedFrom, expectedTo },
    };
  }

  /** Remembers the mapping HR used for files with these headings. Only when the file is a table (a scanner export has no mapping), and never fails the import. */
  async function rememberMappingFor(fileId: string, staff: Parameters<typeof rememberMapping>[1], rawMapping: unknown) {
    try {
      const table = readTable(await sheetsOf(fileId));
      const mapping = table ? checkMapping(rawMapping, table.headers.length) : null;
      if (table && mapping) await rememberMapping(db, staff, signatureOf(table.headers), mapping);
    } catch {
      // The rows are already saved; failing to remember the mapping must not undo or hide that.
    }
  }

  return {
    /** Step 1: an upload address for the file. The browser then PUTs the bytes straight to it. */
    start: (input: { fileName: string; size: number }) => guard((async () => {
      await authorise();
      const contentType = typeof input?.fileName === "string" ? contentTypeFor(input.fileName) : null;
      if (!contentType) throw new AttendanceImportError("validation", "wrong-type");
      if (!Number.isInteger(input.size) || input.size < 1 || input.size > MAX_FILE_BYTES) throw new AttendanceImportError("validation", "too-large");
      return files.requestUpload({ filename: cleanText(input.fileName).slice(0, 255), contentType, size: input.size });
    })()),

    /**
     * Step 2: file-storage checks the file; if it is safe, it is read. A scanner export comes back as its first review. Any other table
     * comes back as its columns to map, with the mapping remembered for those headings applied when there is one, and nothing is saved.
     */
    open: (fileId: string) => guard((async (): Promise<Opened> => {
      await authorise();
      const problem = await files.confirm(fileId);
      if (problem) throw new AttendanceImportError("validation", problem);
      const sheets = await sheetsOf(fileId);
      const scanner = scannerOf(sheets);
      if (scanner) return { kind: "review", review: await review(analyse(scanner, await employees(), { links: [], skipUnlinked: false })) };
      const table = readTable(sheets);
      if (!table) throw new AttendanceImportError("validation", "not-scanner");
      const columns = await columnsStep(table);
      const remembered = checkMapping(columns.mapping, table.headers.length);
      // A remembered mapping is applied automatically: the HR person goes straight to the review.
      if (columns.remembered && remembered) {
        const file = applyMapping(table, remembered);
        if (file) return { kind: "review", mapping: remembered, review: await review(analyse(file, await employees(), { links: [], skipUnlinked: false })) };
      }
      return { kind: "columns", columns };
    })()),

    /** The review again with HR's column mapping (for a table) and link choices applied. Saves nothing. */
    preview: (fileId: string, decisions: unknown, mapping?: unknown) => guard((async () => {
      await authorise();
      const file = await parsed(fileId, mapping);
      const all = await employees();
      return review(analyse(file, all, checkDecisions(file, all, decisions)));
    })()),

    /** Saves the links HR confirmed, then the usable rows, then deletes the file. */
    save: (fileId: string, fileName: string, decisions: unknown, mapping?: unknown, remember = false) => guard((async (): Promise<SavedSummary> => {
      const staff = await authorise();
      if (typeof fileName !== "string" || hasControlCharacters(fileName) || /[\\/]/.test(fileName) || !cleanText(fileName) || cleanText(fileName).length > 255) throw new AttendanceImportError("validation", "name-invalid");
      const file = await parsed(fileId, mapping);
      const all = await employees();
      const chosen = checkDecisions(file, all, decisions);
      const analysis = analyse(file, all, chosen);
      if (analysis.matching.unlinked.length > 0 && !chosen.skipUnlinked) throw new AttendanceImportError("validation", "unlinked-remaining");
      if (analysis.usable.length === 0) throw new AttendanceImportError("validation", "no-usable-rows");
      try {
        await saveLinks(db, staff, chosen.links);
      } catch (error) {
        if (error instanceof LinkRefused) throw new AttendanceImportError("validation", error.reason === "taken" ? "link-taken" : "link-unavailable");
        throw error;
      }
      const saved = await saveRows(db, staff, { fileName: cleanText(fileName), sourceRef: `file-storage:${fileId}`, total: analysis.usable.length + analysis.rejected.length, rejected: analysis.rejected.length, rows: analysis.usable });
      if (remember === true) await rememberMappingFor(fileId, staff, mapping);
      await files.remove(fileId).catch(() => undefined);
      return saved;
    })()),
  };
}
