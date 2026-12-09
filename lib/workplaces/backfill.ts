import { auditStep, deliverAuditEvents, type AuditDatabase } from "../audit";
import type { Staff } from "../portal/client";

/** The same key for "Antipolo  store" and "antipolo store": case, spacing at the ends and runs of spaces are ignored. */
const NORMAL = (column: string) => `lower(regexp_replace(btrim(${column}), '\\s+', ' ', 'g'))`;

export type BackfillGroup = {
  /** The key HR's choice is sent back with; the server compares it with the stored text the same way the plan did. */
  key: string;
  /** The text as most records spell it. */
  text: string;
  employees: number; offers: number; postings: number;
  /** The workplace HRMS would link it to (same name, or the POS location mapping), or null when nothing matches. */
  suggestion: { id: number; name: string } | null;
};
export type BackfillLink = { key: string; workplaceId: number };
export type BackfillSummary = { groups: number; employees: number; offers: number; postings: number };

/**
 * Dry run: the distinct branch / location text on Employees, Offers and job postings that no workplace is attached to yet, with how many records
 * hold it and the workplace it most likely is. Nothing is changed.
 */
export async function planBackfill(db: AuditDatabase): Promise<BackfillGroup[]> {
  const { rows } = await db.query<BackfillGroup>(`
    WITH held AS (
      SELECT btrim(branch) AS text, 'employee' AS kind FROM public.hrms_employees WHERE workplace_id IS NULL AND btrim(coalesce(branch, '')) <> ''
      UNION ALL SELECT btrim(branch), 'offer' FROM public.hrms_offers WHERE workplace_id IS NULL AND btrim(coalesce(branch, '')) <> ''
      UNION ALL SELECT btrim(location), 'posting' FROM public.job_postings WHERE workplace_id IS NULL AND btrim(coalesce(location, '')) <> ''
    ), grouped AS (
      SELECT ${NORMAL("text")} AS key, min(text) AS text,
             count(*) FILTER (WHERE kind = 'employee')::int AS employees, count(*) FILTER (WHERE kind = 'offer')::int AS offers,
             count(*) FILTER (WHERE kind = 'posting')::int AS postings
      FROM held GROUP BY 1
    )
    SELECT g.key, g.text, g.employees, g.offers, g.postings,
           CASE WHEN m.id IS NULL THEN NULL ELSE jsonb_build_object('id', m.id, 'name', m.name) END AS suggestion
    FROM grouped g
    LEFT JOIN LATERAL (
      SELECT w.id, w.name FROM public.hrms_workplaces w
      WHERE w.is_active AND (${NORMAL("w.name")} = g.key
        OR w.pos_branch_id IN (SELECT l.pos_location_id FROM public.hrms_pos_locations l WHERE ${NORMAL("l.hrms_branch")} = g.key))
      ORDER BY (${NORMAL("w.name")} = g.key) DESC, w.id LIMIT 1
    ) m ON true
    ORDER BY (m.id IS NULL), g.employees DESC, g.key`);
  return rows;
}

/**
 * Attaches each chosen workplace to every record that holds the matching text, in one statement with its Audit event (counts only). The text is
 * left as it is and no employment history is written: this records which workplace the text meant; it is not a transfer. Records that already
 * have a workplace are never touched, so a second run changes nothing.
 */
export async function applyBackfill(db: AuditDatabase, staff: Staff, links: BackfillLink[], createdCount: number): Promise<BackfillSummary> {
  const audit = auditStep({ module: "Employee Information", action: "workplaces.linked_existing", staff, target: { type: "workplaces", id: "backfill", display_name: "Workplaces" },
    description: `${staff.name} linked existing records to workplaces.` }, 2, "(SELECT * FROM summary WHERE employees + offers + postings > 0) src",
  `jsonb_build_object('metadata', jsonb_build_object('linked_count', src.groups, 'created_count', ${Math.max(0, Math.trunc(createdCount))}, 'employee_count', src.employees, 'offer_count', src.offers, 'posting_count', src.postings))`);
  const { rows } = await db.query<BackfillSummary>(`
    WITH input AS (SELECT x.key, x.id FROM jsonb_to_recordset($1::jsonb) AS x(key text, id integer) JOIN public.hrms_workplaces w ON w.id = x.id),
    employees AS (UPDATE public.hrms_employees e SET workplace_id = i.id FROM input i WHERE e.workplace_id IS NULL AND ${NORMAL("e.branch")} = i.key RETURNING i.key),
    offers AS (UPDATE public.hrms_offers o SET workplace_id = i.id FROM input i WHERE o.workplace_id IS NULL AND ${NORMAL("o.branch")} = i.key RETURNING i.key),
    postings AS (UPDATE public.job_postings p SET workplace_id = i.id FROM input i WHERE p.workplace_id IS NULL AND ${NORMAL("p.location")} = i.key RETURNING i.key),
    summary AS (SELECT (SELECT count(DISTINCT key) FROM (SELECT key FROM employees UNION ALL SELECT key FROM offers UNION ALL SELECT key FROM postings) k)::int AS groups,
      (SELECT count(*) FROM employees)::int AS employees, (SELECT count(*) FROM offers)::int AS offers, (SELECT count(*) FROM postings)::int AS postings),
    audited AS (${audit.sql})
    SELECT groups, employees, offers, postings FROM summary`, [JSON.stringify(links.map((l) => ({ key: l.key, id: l.workplaceId }))), ...audit.values]);
  const summary = rows[0] ?? { groups: 0, employees: 0, offers: 0, postings: 0 };
  if (summary.employees + summary.offers + summary.postings > 0) await deliverAuditEvents(db, audit.id);
  return summary;
}
