import type { AuditDatabase } from "../audit";

export type ResolvedWorkplace = { name: string; workplaceId: number | null };

/**
 * What an Employee's Branch field means once branches are Workplaces. A name that is a workplace is saved with its id and its canonical spelling;
 * a closed workplace is refused unless it is the one the Employee already has. A name that is no workplace is refused, except the very text the
 * Employee already holds (saved before workplaces existed), so editing another field never forces a change. Returns null for a name HRMS cannot accept.
 */
export async function resolveEmployeeWorkplace(db: AuditDatabase, employeeId: number, typed: string): Promise<ResolvedWorkplace | null> {
  const { rows } = await db.query<{ id: number | null; name: string | null; isActive: boolean | null; current: boolean; branch: string }>(
    `SELECT w.id, w.name, w.is_active AS "isActive", COALESCE(e.workplace_id = w.id, false) AS current, e.branch
     FROM public.hrms_employees e LEFT JOIN public.hrms_workplaces w ON lower(btrim(w.name)) = lower(btrim($2)) WHERE e.id = $1`, [employeeId, typed]);
  const row = rows[0];
  if (!row) return null;
  if (row.id === null || row.name === null) return row.branch.trim().toLowerCase() === typed.trim().toLowerCase() ? { name: row.branch, workplaceId: null } : null;
  return row.isActive || row.current ? { name: row.name, workplaceId: row.id } : null;
}
