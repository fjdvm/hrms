import type { Database } from "../database";

export type ClosedWorkplaceUse = { employees: number; offers: number; postings: number };

/**
 * What still points at a closed workplace, for Needs attention: Employees still working there (HR moves them with the Branch field), Draft Offers
 * (HR picks an open workplace before sending) and Open job postings (so Careers is not advertising a closed place). Separated Employees, sent Offers
 * and closed or filled postings keep their workplace as history and are never counted.
 */
export async function countClosedWorkplaceUse(db: Database): Promise<ClosedWorkplaceUse> {
  const { rows } = await db.query<ClosedWorkplaceUse>(`
    SELECT
      (SELECT count(*)::int FROM public.hrms_employees e JOIN public.hrms_workplaces w ON w.id = e.workplace_id
        WHERE NOT w.is_active AND e.status NOT IN ('Resigned', 'Terminated', 'AWOL')) AS employees,
      (SELECT count(*)::int FROM public.hrms_offers o JOIN public.hrms_workplaces w ON w.id = o.workplace_id
        WHERE NOT w.is_active AND o.status = 'Draft') AS offers,
      (SELECT count(*)::int FROM public.job_postings p JOIN public.hrms_workplaces w ON w.id = p.workplace_id
        WHERE NOT w.is_active AND p.status = 'open') AS postings`);
  return rows[0] ?? { employees: 0, offers: 0, postings: 0 };
}
