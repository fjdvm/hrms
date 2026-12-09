import { database, type Database } from "../../database";
import type { DashboardRange } from "../../dashboard";
import { metric, emptySection, type ReportSection } from "../types";
import { periodParams } from "./params";

/**
 * Job Postings: how many were published in the range (first published), where every posting stands now, and per posting how many Applications came in
 * and how many people were hired in the range. A posting records no closing date, so Closed and Filled are shown as of the report, never as range figures.
 */
export async function jobPostingsSection(range: DashboardRange, db: Database = database): Promise<Omit<ReportSection, "id">> {
  const params = periodParams(range);
  const [published, status, perPosting] = await Promise.all([
    db.query<{ current: number; previous: number }>(
      `SELECT count(*) FILTER (WHERE first_published_at >= $1 AND first_published_at < $2)::int AS current,
              count(*) FILTER (WHERE first_published_at >= $3 AND first_published_at < $4)::int AS previous
       FROM public.job_postings`, params),
    db.query<{ status: string; count: number }>(`SELECT status, count(*)::int AS count FROM public.job_postings GROUP BY status`),
    db.query<{ title: string; location: string; openings: number; status: string; received: number; hired: number }>(
      `SELECT j.title, j.location, j.openings, j.status,
              count(a.id) FILTER (WHERE a.applied_at >= $1 AND a.applied_at < $2)::int AS received,
              count(h.application_id) FILTER (WHERE h.reached_at >= $1 AND h.reached_at < $2)::int AS hired
       FROM public.job_postings j
       LEFT JOIN public.hrms_all_applications a ON a.job_posting_id = j.id
       LEFT JOIN public.hrms_application_stage_history h ON h.application_id = a.id AND h.stage = 'Hired'
       WHERE j.status <> 'draft'
       GROUP BY j.id
       HAVING count(a.id) FILTER (WHERE a.applied_at >= $1 AND a.applied_at < $2) > 0 OR j.status = 'open'
       ORDER BY received DESC, j.title, j.id LIMIT 25`, params.slice(0, 2)),
  ]);
  const count = (name: string) => status.rows.find((row) => row.status === name)?.count ?? 0;
  const section = emptySection("Job Postings", "Job Postings", "Published in this period against the previous period; the status table is as of the report");
  section.metrics = [metric("Job Postings published", published.rows[0].current, published.rows[0].previous)];
  section.tables = [
    { title: "Job Postings by status", asOf: true, columns: ["Status", "Job Postings"],
      rows: [["Open (Published)", count("open")], ["Filled", count("filled")], ["Closed", count("closed")], ["Draft", count("draft")]] },
    { title: "Applications and hires per Job Posting", columns: ["Job Posting", "Location", "Openings", "Status", "Applications received", "Hired"],
      rows: perPosting.rows.map((r) => [r.title, r.location, r.openings, r.status === "open" ? "Open" : r.status === "filled" ? "Filled" : "Closed", r.received, r.hired]) },
  ];
  return section;
}
