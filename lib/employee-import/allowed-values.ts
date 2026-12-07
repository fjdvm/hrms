import type { Database } from "../database";
import { compactWorkingDays } from "../employee-employment";
import { buildRoleList } from "../job-roles";
import { formatClockTime } from "../validators/time";

export type ShiftOption = { label: string; start: string; end: string; days: number[] };
export type AllowedValues = { branches: string[]; positions: string[]; shifts: ShiftOption[] };
/** What the Employees already hold, read once per request: the numbers and Biometric IDs a row may not repeat. */
export type Taken = { employeeNumbers: Set<string>; biometricIds: Set<string> };

export const shiftLabel = (days: readonly number[], start: string, end: string) => `${compactWorkingDays(days)} · ${formatClockTime(start)} – ${formatClockTime(end)}`;
const byLabel = (a: string, b: string) => a.localeCompare(b, "en", { sensitivity: "base" });

/**
 * The branches, positions and shifts HRMS already uses, so the file can never add one. Branches come from Employee records and Offers,
 * positions from the Job title roles list, shifts from the structured shifts on Employees and Offers (days and times, never the free text).
 */
export async function readAllowedValues(db: Database): Promise<AllowedValues> {
  const [{ rows: branches }, { rows: roles }, { rows: titles }, { rows: shifts }] = await Promise.all([
    db.query<{ name: string }>(`SELECT branch AS name FROM public.hrms_employees UNION SELECT branch FROM public.hrms_offers`),
    db.query<{ name: string }>(`SELECT name FROM public.job_roles UNION ALL SELECT title FROM public.job_templates UNION ALL SELECT title FROM public.job_postings`),
    db.query<{ name: string }>(`SELECT position AS name FROM public.hrms_employees`),
    db.query<{ start: string; end: string; days: number[] }>(`
      SELECT to_char(shift_start, 'HH24:MI') AS start, to_char(shift_end, 'HH24:MI') AS end, working_days::int[] AS days FROM public.hrms_employees WHERE shift_start IS NOT NULL
      UNION SELECT to_char(shift_start, 'HH24:MI'), to_char(shift_end, 'HH24:MI'), work_days::int[] FROM public.hrms_offers WHERE shift_start IS NOT NULL AND shift_end IS NOT NULL AND work_days IS NOT NULL`),
  ]);
  const seen = new Set<string>();
  const options = shifts.map((row) => ({ label: shiftLabel(row.days, row.start, row.end), start: row.start, end: row.end, days: [...row.days].sort((a, b) => a - b) }))
    .filter((option) => !seen.has(option.label) && seen.add(option.label)).sort((a, b) => byLabel(a.label, b.label));
  return {
    branches: [...new Set(branches.map((row) => row.name.trim()).filter(Boolean))].sort(byLabel),
    positions: buildRoleList(roles.map((row) => row.name), titles.map((row) => row.name)),
    shifts: options,
  };
}

export async function readTaken(db: Database): Promise<Taken> {
  const { rows } = await db.query<{ number: string; biometric: string | null }>(`SELECT upper(employee_number) AS number, biometric_id AS biometric FROM public.hrms_employees`);
  return { employeeNumbers: new Set(rows.map((row) => row.number)), biometricIds: new Set(rows.flatMap((row) => (row.biometric ? [row.biometric] : []))) };
}
