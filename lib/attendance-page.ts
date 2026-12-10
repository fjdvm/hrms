import { database, type Database } from "./database";
import { accessFor } from "./portal/access";
import { WORKING_STATUSES } from "./employee-fields";

/** The Module that opens the Attendance page and everything on it: attendance is Performance data, so it needs no Module of its own. */
export const ATTENDANCE_MODULE = "Performance";

export class AttendanceReadError extends Error {
  constructor(public readonly reason: "denied" | "invalid" | "unavailable") {
    super(`Attendance: ${reason}`);
  }
}

/** One past import. `from`, `to` and `people` come from the rows it still holds, and are null and 0 when a later import replaced them all. */
export type ImportSummary = {
  id: number; fileName: string; from: string | null; to: string | null; people: number;
  rows: number; rejected: number; importedByName: string;
  /** Manila time, "YYYY-MM-DD HH:mm". */
  importedAt: string;
};
export type EmployeeWithoutBiometricId = { id: number; employeeNumber: string; name: string; position: string };
export type AttendanceOverview = {
  /** The most recent import's period, or null when nothing was imported yet. */
  latestPeriod: { from: string; to: string } | null;
  /** Working Employees (Probationary or Regular) with and without a Biometric ID. */
  withBiometricId: number;
  working: number;
  imports: ImportSummary[];
  without: EmployeeWithoutBiometricId[];
};

const LIST_LIMIT = 500;

/**
 * What the Attendance page shows, read from the existing import records and the Employee records, so it works before any new import exists.
 * Only a Staff member holding the Performance Module may read it, checked with the Portal on every call. Nothing here is written.
 */
export function attendanceFor(sessionHandle: string | undefined, db: Database = database) {
  async function authorise() {
    const access = await accessFor(sessionHandle).check(ATTENDANCE_MODULE);
    if (access.decision !== "allowed") throw new AttendanceReadError(access.decision);
    return access.staff;
  }

  async function overview(): Promise<AttendanceOverview> {
    await authorise();
    const working = WORKING_STATUSES as readonly string[];
    const { rows: imports } = await db.query<ImportSummary>(`
      SELECT i.id, i.file_name AS "fileName", min(a.date)::text AS "from", max(a.date)::text AS "to",
        count(DISTINCT a.employee_id)::int AS people, i.usable_rows AS rows, i.rejected_rows AS rejected,
        i.imported_by_name AS "importedByName", to_char(i.imported_at AT TIME ZONE 'Asia/Manila', 'YYYY-MM-DD HH24:MI') AS "importedAt"
      FROM public.hrms_performance_imports i LEFT JOIN public.hrms_performance_attendance a ON a.import_id = i.id
      GROUP BY i.id ORDER BY i.id DESC LIMIT ${LIST_LIMIT}`);
    const { rows: counts } = await db.query<{ working: number; withId: number }>(`
      SELECT count(*)::int AS working, count(biometric_id)::int AS "withId" FROM public.hrms_employees WHERE status = ANY($1::text[])`, [working]);
    const { rows: without } = await db.query<EmployeeWithoutBiometricId>(`
      SELECT id, employee_number AS "employeeNumber", full_name AS name, position FROM public.hrms_employees
      WHERE status = ANY($1::text[]) AND biometric_id IS NULL ORDER BY full_name, id LIMIT ${LIST_LIMIT}`, [working]);
    const latest = imports.find((row) => row.from && row.to);
    return {
      latestPeriod: latest?.from && latest.to ? { from: latest.from, to: latest.to } : null,
      withBiometricId: counts[0]?.withId ?? 0, working: counts[0]?.working ?? 0, imports, without,
    };
  }

  return { overview };
}
