import { database, type Database } from "../../database";
import type { DashboardRange } from "../../dashboard";
import { TAKES_PLACE } from "../../interview-booking";
import { metric, emptySection, type ReportSection } from "../types";
import { periodParams } from "./params";

/**
 * Interviews: scheduled and held in the range against the previous period, by type, and how many are still to come. An Interview that no longer takes
 * place (its Application left the Interview Stage with no result) is not counted. Interviews record no cancellation, so none is reported.
 */
export async function interviewsSection(range: DashboardRange, now: Date, db: Database = database): Promise<Omit<ReportSection, "id">> {
  const params = periodParams(range);
  const nowIso = now.toISOString();
  const [totals, byType, upcoming] = await Promise.all([
    db.query<{ scheduled: number; prev_scheduled: number; held: number; prev_held: number }>(
      `SELECT count(*) FILTER (WHERE i.starts_at >= $1 AND i.starts_at < $2)::int AS scheduled,
              count(*) FILTER (WHERE i.starts_at >= $3 AND i.starts_at < $4)::int AS prev_scheduled,
              count(*) FILTER (WHERE i.starts_at >= $1 AND i.starts_at < $2 AND i.starts_at < $5)::int AS held,
              count(*) FILTER (WHERE i.starts_at >= $3 AND i.starts_at < $4 AND i.starts_at < $5)::int AS prev_held
       FROM public.hrms_application_interviews i JOIN public.hrms_all_applications a ON a.id = i.application_id
       WHERE ${TAKES_PLACE}`, [...params, nowIso]),
    db.query<{ type: string; count: number }>(
      `SELECT i.type, count(*)::int AS count FROM public.hrms_application_interviews i JOIN public.hrms_all_applications a ON a.id = i.application_id
       WHERE ${TAKES_PLACE} AND i.starts_at >= $1 AND i.starts_at < $2 GROUP BY i.type`, params.slice(0, 2)),
    db.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM public.hrms_application_interviews i JOIN public.hrms_all_applications a ON a.id = i.application_id
       WHERE ${TAKES_PLACE} AND i.starts_at >= $1`, [nowIso]),
  ]);
  const t = totals.rows[0];
  const section = emptySection("Interviews", "Interviews", "Interviews that start in this period against the previous period");
  section.metrics = [metric("Interviews held", t.held, t.prev_held), metric("Interviews scheduled", t.scheduled, t.prev_scheduled)];
  const total = byType.rows.reduce((sum, r) => sum + r.count, 0);
  section.tables = [
    { title: "Interviews by type", columns: ["Type", "Interviews", "% of total"],
      rows: ["Online", "In person"].map((type) => { const n = byType.rows.find((r) => r.type === type)?.count ?? 0; return [type, n, `${total ? ((n / total) * 100).toFixed(1) : "0.0"}%`]; }) },
    { title: "Still to come", asOf: true, columns: ["Measure", "Interviews"], rows: [["Upcoming Interviews", upcoming.rows[0].count]] },
  ];
  return section;
}
