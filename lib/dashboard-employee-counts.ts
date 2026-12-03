import { database, type Database } from "./database";
import type { EmployeeCounts } from "./dashboard-employee-card";
import { headcountMonthEnds, type HeadcountCounts } from "./dashboard-headcount";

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

/**
 * Employee counts by start date, whatever the status: before the period, inside it, and after it (hired, not started yet),
 * plus the Ending headcount of each of the last six Manila months (everyone started by its last day, or by today).
 */
export async function headcountSummary(period: HeadcountCounts["period"], now: Date, db: Database = database): Promise<HeadcountCounts> {
  const ends = headcountMonthEnds(now);
  const [counts, months] = await Promise.all([
    db.query<Pick<HeadcountCounts, "before" | "joiners" | "later">>(
      `SELECT count(*) FILTER (WHERE start_date < $1::date)::int AS before,
              count(*) FILTER (WHERE start_date >= $1::date AND start_date <= $2::date)::int AS joiners,
              count(*) FILTER (WHERE start_date > $2::date)::int AS later
       FROM public.hrms_employees`,
      [period.start, period.end],
    ),
    db.query<{ month: string; total: number }>(
      `SELECT m.month, (SELECT count(*)::int FROM public.hrms_employees e WHERE e.start_date <= m.as_of) AS total
       FROM unnest($1::text[], $2::date[]) AS m(month, as_of) ORDER BY m.month`,
      [ends.map((e) => e.month), ends.map((e) => e.asOf)],
    ),
  ]);
  return { period, ...counts.rows[0], months: months.rows };
}
