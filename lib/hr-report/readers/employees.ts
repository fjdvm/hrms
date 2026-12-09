import { database, type Database } from "../../database";
import type { DashboardRange } from "../../dashboard";
import { EMPLOYMENT_END_SQL } from "../../employment-end";
import { metric, emptySection, type ReportSection } from "../types";
import { dayParams } from "./params";

/**
 * Employee Information: joiners (by start date, as Headcount Trend counts), leavers (by the date employment ended: a Resigned last working day or the
 * Manila date a Terminated or AWOL status was set) and the Ending headcount for the range against the previous period, then the current Employees by Branch
 * and status as of the report. Counts only: no name, pay, ID or contact detail.
 */
export async function employeesSection(range: DashboardRange, db: Database = database): Promise<Omit<ReportSection, "id">> {
  const params = dayParams(range);
  const [movement, branches, statuses] = await Promise.all([
    db.query<{ joiners: number; prev_joiners: number; leavers: number; prev_leavers: number; started_end: number; prev_started_end: number; left_end: number; prev_left_end: number }>(
      `WITH e AS (SELECT start_date, ${EMPLOYMENT_END_SQL} AS ended FROM public.hrms_employees e)
       SELECT count(*) FILTER (WHERE start_date BETWEEN $1::date AND $2::date)::int AS joiners,
              count(*) FILTER (WHERE start_date BETWEEN $3::date AND $4::date)::int AS prev_joiners,
              count(*) FILTER (WHERE ended::date BETWEEN $1::date AND $2::date)::int AS leavers,
              count(*) FILTER (WHERE ended::date BETWEEN $3::date AND $4::date)::int AS prev_leavers,
              count(*) FILTER (WHERE start_date <= $2::date)::int AS started_end,
              count(*) FILTER (WHERE start_date <= $4::date)::int AS prev_started_end,
              count(*) FILTER (WHERE start_date <= $2::date AND ended::date <= $2::date)::int AS left_end,
              count(*) FILTER (WHERE start_date <= $4::date AND ended::date <= $4::date)::int AS prev_left_end
       FROM e`, params),
    db.query<{ branch: string; count: number }>(
      `SELECT branch, count(*)::int AS count FROM public.hrms_employees WHERE status IN ('Onboarding', 'Probationary', 'Regular') GROUP BY branch ORDER BY branch`),
    db.query<{ status: string; count: number }>(
      `SELECT status, count(*)::int AS count FROM public.hrms_employees WHERE status IN ('Onboarding', 'Probationary', 'Regular') GROUP BY status`),
  ]);
  const m = movement.rows[0];
  const section = emptySection("Employee Information", "Employees", "Headcount movement in this period against the previous period; the tables are as of the report");
  section.metrics = [
    metric("Joiners (by start date)", m.joiners, m.prev_joiners),
    metric("Leavers (resigned, terminated or AWOL)", m.leavers, m.prev_leavers, "count", "none"),
    metric("Ending headcount", m.started_end - m.left_end, m.prev_started_end - m.prev_left_end),
  ];
  const at = (status: string) => statuses.rows.find((row) => row.status === status)?.count ?? 0;
  section.tables = [
    { title: "Current Employees by status", asOf: true, columns: ["Status", "Employees"], rows: [["Onboarding", at("Onboarding")], ["Probationary", at("Probationary")], ["Regular", at("Regular")]] },
    { title: "Current Employees by Branch", asOf: true, columns: ["Branch", "Employees"], rows: branches.rows.map((r) => [r.branch, r.count]) },
  ];
  return section;
}
