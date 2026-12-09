import { database, type Database } from "../../database";
import type { DashboardRange } from "../../dashboard";
import { dayParams } from "./params";
import { metric, emptySection, type ReportSection } from "../types";

const BANDS = [["90 to 100", 90, 100], ["80 to 89", 80, 89], ["70 to 79", 70, 79], ["60 to 69", 60, 69], ["Below 60", 0, 59]] as const;

/**
 * Performance: the company Evaluation periods that END inside the range (the period names say which), their submitted Evaluations, average score, rating
 * bands, KPI averages and the Development needs flagged in the range. Each Evaluation is counted once, at its latest submitted version. Aggregates only:
 * no Employee, score or rating comment is shown for one person.
 */
export async function performanceSection(range: DashboardRange, db: Database = database): Promise<Omit<ReportSection, "id">> {
  const days = dayParams(range);
  const latest = `SELECT DISTINCT ON (s.evaluation_id) s.id, s.evaluation_id, s.score, s.rating, p.end_date
     FROM public.hrms_evaluation_submissions s
     JOIN public.hrms_evaluations v ON v.id = s.evaluation_id AND v.status = 'Evaluated'
     JOIN public.hrms_evaluation_periods p ON p.id = v.period_id AND p.kind = 'Company'
     ORDER BY s.evaluation_id, s.version DESC`;
  const [periods, totals, bands, kpis, needs] = await Promise.all([
    db.query<{ label: string }>(
      `SELECT to_char(start_date, 'Mon DD, YYYY') || ' – ' || to_char(end_date, 'Mon DD, YYYY') AS label FROM public.hrms_evaluation_periods
       WHERE kind = 'Company' AND end_date BETWEEN $1::date AND $2::date ORDER BY end_date, id`, days.slice(0, 2)),
    db.query<{ submitted: number; prev_submitted: number; average: number | null; prev_average: number | null; in_review: number }>(
      `WITH l AS (${latest})
       SELECT count(*) FILTER (WHERE end_date BETWEEN $1::date AND $2::date)::int AS submitted,
              count(*) FILTER (WHERE end_date BETWEEN $3::date AND $4::date)::int AS prev_submitted,
              (avg(score) FILTER (WHERE end_date BETWEEN $1::date AND $2::date))::float8 AS average,
              (avg(score) FILTER (WHERE end_date BETWEEN $3::date AND $4::date))::float8 AS prev_average,
              (SELECT count(*) FROM public.hrms_evaluations e JOIN public.hrms_evaluation_periods p ON p.id = e.period_id
                WHERE e.status = 'In review' AND p.kind = 'Company' AND p.end_date BETWEEN $1::date AND $2::date)::int AS in_review
       FROM l`, days),
    db.query<{ band: number; count: number }>(
      `WITH l AS (${latest}) SELECT CASE WHEN rating >= 90 THEN 0 WHEN rating >= 80 THEN 1 WHEN rating >= 70 THEN 2 WHEN rating >= 60 THEN 3 ELSE 4 END AS band, count(*)::int AS count
       FROM l WHERE end_date BETWEEN $1::date AND $2::date GROUP BY 1`, days.slice(0, 2)),
    db.query<{ name: string; source: string; target: string; average: number | null; scored: number; na: number }>(
      `WITH l AS (${latest})
       SELECT r.name, r.source, r.target, (avg(r.result) FILTER (WHERE r.status = 'scored'))::float8 AS average,
              count(*) FILTER (WHERE r.status = 'scored')::int AS scored, count(*) FILTER (WHERE r.status = 'not-applicable')::int AS na
       FROM l JOIN public.hrms_evaluation_results r ON r.submission_id = l.id
       WHERE l.end_date BETWEEN $1::date AND $2::date GROUP BY r.kpi_id, r.name, r.source, r.target ORDER BY r.name`, days.slice(0, 2)),
    db.query<{ current: number; previous: number }>(
      `SELECT count(*) FILTER (WHERE (flagged_at AT TIME ZONE 'Asia/Manila')::date BETWEEN $1::date AND $2::date)::int AS current,
              count(*) FILTER (WHERE (flagged_at AT TIME ZONE 'Asia/Manila')::date BETWEEN $3::date AND $4::date)::int AS previous
       FROM public.hrms_development_needs`, days),
  ]);
  const t = totals.rows[0];
  const section = emptySection("Performance", "Performance", "Evaluation periods that end inside this period, against those ending in the previous period");
  section.remarks.push(periods.rows.length ? `Evaluation periods included: ${periods.rows.map((r) => r.label).join("; ")}.` : "No Evaluation period ends inside this range.");
  section.metrics = [
    metric("Evaluations submitted", t.submitted, t.prev_submitted),
    metric("Average score", t.average, t.prev_average, "decimal"),
    metric("Development needs flagged", needs.rows[0].current, needs.rows[0].previous, "count", "none"),
  ];
  if (t.in_review > 0) section.remarks.push(`${t.in_review} Evaluations in these periods are still In review and are not counted.`);
  const total = bands.rows.reduce((sum, r) => sum + r.count, 0);
  section.tables = [
    { title: "Rating distribution", columns: ["Rating", "Evaluations", "% of total"],
      rows: BANDS.map(([label], index) => { const n = bands.rows.find((r) => r.band === index)?.count ?? 0; return [label, n, `${total ? ((n / total) * 100).toFixed(1) : "0.0"}%`]; }) },
    { title: "KPI averages", columns: ["KPI", "Source", "Target", "Average result", "Evaluations scored", "Not applicable"],
      rows: kpis.rows.map((r) => [r.name, r.source, r.target, r.average === null ? "Not applicable" : r.average.toFixed(1), r.scored, r.na]) },
  ];
  return section;
}
