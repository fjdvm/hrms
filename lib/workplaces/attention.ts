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

/**
 * Working Employees whose most recent POS sale (last 30 days, any linked account) was at a store or bazaar other than their current workplace.
 * HRMS owns the workplace, so this never changes it: HR confirms a transfer or ignores it. Sales at a POS branch with no workplace are not compared.
 */
export async function countSalesAtOtherBranch(db: Database, today: string): Promise<number> {
  const { rows } = await db.query<{ count: number }>(`
    SELECT count(*)::int AS count FROM (
      SELECT DISTINCT ON (e.id) e.workplace_id AS home, w.id AS sold
      FROM public.hrms_employees e
      JOIN public.hrms_pos_account_links l ON l.employee_id = e.id AND l.unlinked_at IS NULL
      JOIN public.hrms_pos_sales_daily s ON s.portal_user_id = l.portal_user_id AND s.business_date >= $1::date - 30
      JOIN public.hrms_workplaces w ON w.pos_branch_id = s.location_id
      WHERE e.workplace_id IS NOT NULL AND e.status IN ('Probationary', 'Regular')
      ORDER BY e.id, s.business_date DESC, s.net_sales DESC, w.id
    ) latest WHERE sold <> home`, [today]);
  return rows[0]?.count ?? 0;
}
