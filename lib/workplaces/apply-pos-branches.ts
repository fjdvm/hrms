import { auditStep, deliverAuditEvents, type AuditDatabase } from "../audit";
import type { PosBranch } from "./pos-branches";

export type ApplySource = "read" | "change-call";
export type ApplySummary = { added: number; renamed: number; closed: number; reopened: number };

/** A POS branch has the name of a workplace HR created (names are unique ignoring case and spacing). Nothing was saved; HR renames the HRMS site. */
export class WorkplaceNameClash extends Error {}

const SYSTEM = { type: "system", id: "hrms", display_name: "HRMS" };

/**
 * Applies the POS list to the Workplaces in one statement, so it is all or nothing and the Audit event commits with it. It adds new POS branches,
 * and updates the name, type and open/closed flag of known ones; it never touches an HRMS-managed workplace and never removes a row (the POS never
 * deletes). A renamed branch's current name is written onto its Employees, its unsent Offers and its job postings; a sent Offer keeps the name it
 * was sent with. A rename is not a transfer, so no employment history is written for it.
 */
export async function applyPosBranches(db: AuditDatabase, branches: PosBranch[], source: ApplySource): Promise<ApplySummary> {
  const incoming = JSON.stringify(branches.map((b) => ({ id: b.branchId, name: b.branchName, type: b.branchType, active: b.isActive })));
  const audit = auditStep({ module: "Employee Information", action: "workplaces.synced_from_pos", actor: SYSTEM, target: { type: "workplaces", id: "pos", display_name: "Workplaces" },
    description: "Workplaces were updated from the POS stores and bazaars." }, 3, "(SELECT * FROM summary WHERE added + renamed + closed + reopened > 0) src",
  `jsonb_build_object('metadata', jsonb_build_object('source', $2::text, 'added_count', src.added, 'renamed_count', src.renamed, 'closed_count', src.closed, 'reopened_count', src.reopened))`);
  try {
    const { rows } = await db.query<ApplySummary>(`
      WITH sync AS MATERIALIZED (SELECT set_config('hrms.workplace_sync', 'on', true)),
      incoming AS (SELECT * FROM jsonb_to_recordset($1::jsonb) AS x(id integer, name text, type text, active boolean)),
      before AS (SELECT w.pos_branch_id, w.name, w.is_active FROM public.hrms_workplaces w WHERE w.source = 'pos'),
      summary AS (
        SELECT count(*) FILTER (WHERE b.pos_branch_id IS NULL)::int AS added,
               count(*) FILTER (WHERE b.pos_branch_id IS NOT NULL AND b.name <> i.name)::int AS renamed,
               count(*) FILTER (WHERE b.is_active AND NOT i.active)::int AS closed,
               count(*) FILTER (WHERE b.pos_branch_id IS NOT NULL AND NOT b.is_active AND i.active)::int AS reopened
        FROM incoming i LEFT JOIN before b ON b.pos_branch_id = i.id
      ),
      upserted AS (
        INSERT INTO public.hrms_workplaces (name, source, pos_branch_id, pos_branch_type, is_active, synced_at)
        SELECT i.name, 'pos', i.id, i.type, i.active, clock_timestamp() FROM incoming i CROSS JOIN sync
        ON CONFLICT (pos_branch_id) DO UPDATE SET name = EXCLUDED.name, pos_branch_type = EXCLUDED.pos_branch_type, is_active = EXCLUDED.is_active,
          synced_at = EXCLUDED.synced_at, updated_at = clock_timestamp()
        RETURNING id, name
      ),
      employees AS (UPDATE public.hrms_employees e SET branch = u.name FROM upserted u WHERE e.workplace_id = u.id AND e.branch <> u.name RETURNING 1),
      offers AS (UPDATE public.hrms_offers o SET branch = u.name FROM upserted u WHERE o.workplace_id = u.id AND o.status = 'Draft' AND o.branch <> u.name RETURNING 1),
      postings AS (UPDATE public.job_postings p SET location = u.name FROM upserted u WHERE p.workplace_id = u.id AND p.location <> u.name RETURNING 1),
      audited AS (${audit.sql})
      SELECT added, renamed, closed, reopened FROM summary`, [incoming, source, ...audit.values]);
    const summary = rows[0] ?? { added: 0, renamed: 0, closed: 0, reopened: 0 };
    if (summary.added + summary.renamed + summary.closed + summary.reopened > 0) await deliverAuditEvents(db, audit.id);
    return summary;
  } catch (error) {
    if ((error as { code?: string }).code === "23505") throw new WorkplaceNameClash("A POS branch has the name of an HRMS workplace.");
    throw error;
  }
}
