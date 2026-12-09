import { queueAuditedChange } from "../audit";
import type { Database } from "../database";
import type { Staff } from "../portal/client";
import type { ReadyRow } from "./rules";

export type CreateResult = { created: number; failed: number; failedLines: number[] };
export const IMPORT_MODULE = "Employee Information";

/**
 * One Employee per row, each in its own statement (so its own transaction): a row that fails leaves the others alone. The actor is set
 * in the same statement, so the Employee change trigger writes the ordinary creation entry ("Hired") under the Staff member's name.
 * A number or Biometric ID taken a moment ago creates nothing (ON CONFLICT) and counts as failed. No Offer, Application or Portal account.
 */
async function createOne(db: Database, staff: Pick<Staff, "id" | "username" | "name">, row: ReadyRow): Promise<boolean> {
  const { rows } = await db.query<{ id: number }>(`
    WITH actor AS (SELECT set_config('hrms.actor_id', $1, true) AS id, set_config('hrms.actor_name', $2, true) AS name)
    INSERT INTO public.hrms_employees (employee_number, full_name, email, mobile, branch, workplace_id, position, status, start_date, probation_end_date, biometric_id,
      shift_start, shift_end, working_days, hired_by_name, imported_at)
    SELECT $3, $4, $5, $6, w.name, w.id, $8, $9, $10::date, $11::date, $12, $13::time, $14::time, $15::smallint[], actor.name, clock_timestamp()
    FROM actor JOIN public.hrms_workplaces w ON lower(btrim(w.name)) = lower(btrim($7))
    ON CONFLICT DO NOTHING RETURNING id`,
  [staff.id ?? staff.username, staff.name, row.employeeNumber, row.fullName, row.email, row.phone, row.branch, row.position, row.status, row.startDate, row.probationEndDate,
    row.biometricId, row.shift?.start ?? null, row.shift?.end ?? null, row.shift ? `{${row.shift.days.join(",")}}` : null]);
  return rows.length === 1;
}

export async function createEmployees(db: Database, staff: Pick<Staff, "id" | "username" | "name">, ready: readonly ReadyRow[]): Promise<CreateResult> {
  const failedLines: number[] = [];
  for (const row of ready) {
    try {
      if (!(await createOne(db, staff, row))) failedLines.push(row.line);
    } catch {
      failedLines.push(row.line); // This row could not be saved (a rule in the database refused it); the rest carry on.
    }
  }
  return { created: ready.length - failedLines.length, failed: failedLines.length, failedLines };
}

/** The one summary event for the whole import: counts only, never a name, number, contact detail, Biometric ID or file name. */
export async function recordImportSummary(db: Database, staff: Pick<Staff, "id" | "username" | "name">, counts: { ready: number; created: number; rejected: number }) {
  await queueAuditedChange(db, {
    module: IMPORT_MODULE, action: "employees.imported", staff, target: { type: "employee_import", id: "employees", display_name: "Employee import" },
    description: "Employees were imported from a file.",
    metadata: { ready_count: counts.ready, created_count: counts.created, rejected_count: counts.rejected },
  }, `SELECT 1 AS done`);
}
