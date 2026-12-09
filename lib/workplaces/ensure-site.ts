import { queueAuditedChange, type AuditDatabase } from "../audit";
import type { Staff } from "../portal/client";
import { cleanSiteName } from "./site-name";

export type EnsuredSite = { id: number; name: string } | { problem: string };

/**
 * "Custom" on a Branch or Location dropdown: finds the workplace with this name (any source, any case), or adds a new HRMS site so the next dropdown lists it.
 * A closed workplace is reopened by HR on the Workplaces screen, not here, so it is refused. A name that is not a valid place name is refused with the reason.
 * Adding is an Audit Event under the Staff member making the change, the same one the Workplaces screen sends.
 */
export async function ensureHrmsSite(db: AuditDatabase, staff: Staff, raw: unknown): Promise<EnsuredSite> {
  const cleaned = cleanSiteName(raw);
  if ("problem" in cleaned) return cleaned;
  const found = await db.query<{ id: number; name: string; isActive: boolean }>(`SELECT id, name, is_active AS "isActive" FROM public.hrms_workplaces WHERE lower(btrim(name)) = lower($1) LIMIT 1`, [cleaned.name]);
  if (found.rows[0]) return found.rows[0].isActive ? { id: found.rows[0].id, name: found.rows[0].name } : { problem: "That workplace is closed. Reopen it on the Workplaces screen first." };
  const { rows } = await queueAuditedChange<{ id: number }>(db, { module: "Employee Information", action: "workplace.created", staff, target: { type: "workplace", id: "new", display_name: "Workplace" },
    description: `${staff.name} added an HRMS workplace.`, metadata: { source: "hrms" } },
    `INSERT INTO public.hrms_workplaces (name, source) VALUES ($1, 'hrms') ON CONFLICT DO NOTHING RETURNING id`, [cleaned.name]);
  if (rows[0]) return { id: rows[0].id, name: cleaned.name };
  const again = await db.query<{ id: number; name: string }>(`SELECT id, name FROM public.hrms_workplaces WHERE lower(btrim(name)) = lower($1) AND is_active LIMIT 1`, [cleaned.name]);
  return again.rows[0] ?? { problem: "That workplace could not be added. Try again." };
}
