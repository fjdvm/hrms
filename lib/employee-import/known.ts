import type { Database } from "../database";
import { buildRoleList } from "../job-roles";
import { matchKey } from "../validators/text";
import type { Known } from "./rules";

/** Today's date in Manila, as YYYY-MM-DD: a start date after it is in the future. */
export const manilaToday = (now: Date = new Date()) => now.toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });

/**
 * What a row is checked against, read from HRMS: the branches in use (Employees and Offers), the positions HR can pick elsewhere (the
 * Job title list plus every title in use), and the Employee numbers and Biometric IDs already taken.
 */
export async function readKnown(db: Database, now: Date = new Date()): Promise<Known> {
  const [branches, positions, people] = await Promise.all([
    db.query<{ name: string }>(`SELECT branch AS name FROM public.hrms_employees UNION SELECT branch FROM public.hrms_offers`),
    db.query<{ name: string }>(`SELECT name FROM public.job_roles UNION ALL SELECT title FROM public.job_templates UNION ALL SELECT title FROM public.job_postings
      UNION ALL SELECT position FROM public.hrms_employees`),
    db.query<{ number: string; biometric: string | null }>(`SELECT employee_number AS number, biometric_id AS biometric FROM public.hrms_employees`),
  ]);
  const seen = new Map<string, string>();
  for (const { name } of branches.rows) if (name && !seen.has(matchKey(name))) seen.set(matchKey(name), name);
  return {
    branches: [...seen.values()].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" })),
    positions: buildRoleList(positions.rows.map((row) => row.name)),
    employeeNumbers: new Set(people.rows.map((row) => matchKey(row.number))),
    biometricIds: new Set(people.rows.flatMap((row) => (row.biometric ? [row.biometric] : []))),
    today: manilaToday(now),
  };
}
