import type { Database } from "../database";
import type { ReadyRow } from "./row-rules";

export type CreateOutcome = { created: number; failed: { rowNumber: number; reason: string }[] };
const ALREADY_EXISTS = "Already exists.";
const BIOMETRIC_TAKEN = "Biometric ID already belongs to another Employee.";
const NUMBER_PREFIX = /^BR-EMP-(\d{1,9})$/i;

/**
 * Creates one Employee as one statement, so it either exists whole or not at all: a Probationary or Regular record with no Application or
 * Offer behind it, flagged as imported (HRMS shows "Account not set up" until a Portal account exists). The record's own change trigger writes
 * the ordinary "Hired" entry of its history. Pay, employment type, reports-to and probation length are not in the file and stay empty. Returns
 * false when the employee number or Biometric ID was taken in the meantime, which the unique indexes decide, never a check made earlier.
 */
async function createOne(db: Database, staffName: string, row: ReadyRow): Promise<boolean> {
  const { rows } = await db.query<{ id: number }>(`
    INSERT INTO public.hrms_employees (employee_number, full_name, email, position, branch, start_date, status, hired_by_name, mobile, probation_end_date,
      shift_start, shift_end, working_days, biometric_id, imported_at, imported_by)
    VALUES ($1, $2, $3, $4, $5, $6::date, $7, $8, $9, $10::date, $11::time, $12::time, $13::smallint[], $14, clock_timestamp(), $8)
    ON CONFLICT DO NOTHING RETURNING id`,
  [row.employeeNumber, row.fullName, row.email, row.position, row.branch, row.startDate, row.status, staffName, row.phone, row.probationEndDate,
    row.shift.start, row.shift.end, row.shift.days, row.biometricId]);
  return rows.length === 1;
}

/** Why a row that was not created could not be: the number, or else the Biometric ID, was taken by someone in the meantime. */
async function whyNot(db: Database, row: ReadyRow): Promise<string> {
  const { rows } = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.hrms_employees WHERE upper(employee_number) = upper($1)`, [row.employeeNumber]);
  return rows[0].n > 0 ? ALREADY_EXISTS : BIOMETRIC_TAKEN;
}

/**
 * Creates the ready rows one at a time, each in its own statement: a failure on one row (taken in the meantime, or any database error) is
 * counted and the others still go ahead. Afterwards the employee-number sequence is moved past the highest imported "BR-EMP-n" number, so a
 * later hire can never be given a number an import already used.
 */
export async function createEmployees(db: Database, staffName: string, rows: readonly ReadyRow[]): Promise<CreateOutcome> {
  const outcome: CreateOutcome = { created: 0, failed: [] };
  let highest = 0;
  for (const row of rows) {
    try {
      if (await createOne(db, staffName, row)) {
        outcome.created += 1;
        highest = Math.max(highest, Number(NUMBER_PREFIX.exec(row.employeeNumber)?.[1] ?? 0));
      } else {
        outcome.failed.push({ rowNumber: row.rowNumber, reason: await whyNot(db, row).catch(() => ALREADY_EXISTS) });
      }
    } catch {
      outcome.failed.push({ rowNumber: row.rowNumber, reason: "This row could not be saved. Upload the file again to retry it." });
    }
  }
  if (highest > 0) {
    await db.query(`SELECT setval('public.hrms_employee_number_seq', $1::bigint) WHERE $1::bigint > (SELECT last_value FROM public.hrms_employee_number_seq)`, [highest]).catch(() => undefined);
  }
  return outcome;
}
