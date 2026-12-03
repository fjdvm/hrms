import { database, type Database } from "./database";
import type { EmployeeCounts } from "./dashboard-employee-card";

/**
 * The Dashboard's shared Employee counts, read from the Employee records: every Employee (Active and Onboarding) and how
 * many are Onboarding. Not range-based. Total Employee, Branch Distribution and Headcount Trend all read this one query.
 */
export async function employeeCountsSummary(db: Database = database): Promise<EmployeeCounts> {
  const { rows } = await db.query<EmployeeCounts>(
    `SELECT count(*)::int AS total, count(*) FILTER (WHERE status = 'Onboarding')::int AS onboarding
     FROM public.hrms_employees WHERE status IN ('Active', 'Onboarding')`,
  );
  return rows[0];
}
