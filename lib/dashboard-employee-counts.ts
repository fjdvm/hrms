import { database, type Database } from "./database";
import type { EmployeeCounts } from "./dashboard-employee-card";

/**
 * The Dashboard's shared Employee counts, read from the Employee records: every Employee (Active and Onboarding), how
 * many are Onboarding, and how many per Branch. Not range-based. Total Employee, Branch Distribution and Headcount
 * Trend all read this one module.
 */
export async function employeeCountsSummary(db: Database = database): Promise<EmployeeCounts> {
  const { rows } = await db.query<{ branch: string; count: number; onboarding: number }>(
    `SELECT branch, count(*)::int AS count, count(*) FILTER (WHERE status = 'Onboarding')::int AS onboarding
     FROM public.hrms_employees WHERE status IN ('Active', 'Onboarding') GROUP BY branch ORDER BY branch`,
  );
  return {
    total: rows.reduce((sum, r) => sum + r.count, 0),
    onboarding: rows.reduce((sum, r) => sum + r.onboarding, 0),
    branches: rows.map(({ branch, count }) => ({ branch, count })),
  };
}
