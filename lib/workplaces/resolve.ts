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

/**
 * A job posting's Location. An empty Location is a draft not filled in yet.
 * For a POS role (`posRole`) the Location must be a POS workplace: saved with its id and canonical spelling; a closed one is refused unless the
 * posting already has it; any other name is refused unless it is the very text the posting already holds.
 * For any other role the Location is free text: a name that is an open workplace (or the one the posting has) still links to it with its canonical
 * spelling, and anything else is saved as typed with no workplace. Returns null for a name HRMS cannot accept. `postingId` is null for a posting not saved yet.
 */
export async function resolvePostingWorkplace(db: AuditDatabase, postingId: string | null, typed: string, posRole: boolean): Promise<ResolvedWorkplace | null> {
  if (!typed.trim()) return { name: "", workplaceId: null };
  const { rows } = await db.query<{ id: number | null; name: string | null; source: string | null; isActive: boolean | null; current: boolean; held: string | null }>(
    `SELECT w.id, w.name, w.source, w.is_active AS "isActive",
            COALESCE(w.id = (SELECT p.workplace_id FROM public.job_postings p WHERE p.id::text = $1), false) AS current,
            (SELECT p.location FROM public.job_postings p WHERE p.id::text = $1) AS held
     FROM (SELECT 1) one LEFT JOIN public.hrms_workplaces w ON lower(btrim(w.name)) = lower(btrim($2))`, [postingId, typed]);
  const row = rows[0];
  if (!row) return null;
  const usable = row.id !== null && row.name !== null && (row.isActive || row.current);
  if (!posRole) return usable ? { name: row.name!, workplaceId: row.id } : { name: typed.trim(), workplaceId: null };
  if (usable && row.source === "pos") return { name: row.name!, workplaceId: row.id };
  return row.held !== null && row.held.trim().toLowerCase() === typed.trim().toLowerCase() ? { name: row.held, workplaceId: row.current ? row.id : null } : null;
}

/** The same rule for a Draft Offer's workplace: an open workplace (or the one the Offer already has), saved with its id and canonical name. Null for anything else. */
export async function resolveOfferWorkplace(db: AuditDatabase, offerId: number, typed: string): Promise<{ name: string; workplaceId: number } | null> {
  const { rows } = await db.query<{ id: number; name: string; isActive: boolean; current: boolean }>(
    `SELECT w.id, w.name, w.is_active AS "isActive", COALESCE(w.id = o.workplace_id, false) AS current
     FROM public.hrms_workplaces w LEFT JOIN public.hrms_offers o ON o.id = $1 WHERE lower(btrim(w.name)) = lower(btrim($2))`, [offerId, typed]);
  const row = rows[0];
  return row && (row.isActive || row.current) ? { name: row.name, workplaceId: row.id } : null;
}
