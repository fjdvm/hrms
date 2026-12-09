import { database, type Database } from "../../database";
import type { DashboardRange } from "../../dashboard";
import { applicantSourcesSummary, applicantsSummary, hiringPipelineSummary } from "../../dashboard-data";
import { share } from "../figures";
import { metric, emptySection, type ReportSection } from "../types";
import { periodParams } from "./params";

const STAGES = ["New", "Screening", "Interview", "Offer", "Hired", "Rejected", "Withdrawn"] as const;

/**
 * Applications: received, hired and rejected in the range against the previous period; where this period's Applications stand now (each counted once);
 * where they came from and how far they got. Withdrawn has no date, so it only appears in the stage table. Counts only: no applicant is named.
 */
export async function applicationsSection(range: DashboardRange, db: Database = database): Promise<Omit<ReportSection, "id">> {
  const params = periodParams(range);
  const [received, outcomes, stages, sources, pipeline] = await Promise.all([
    applicantsSummary(range, db),
    db.query<{ hired: number; prev_hired: number; rejected: number; prev_rejected: number }>(
      `SELECT count(*) FILTER (WHERE stage = 'Hired' AND reached_at >= $1 AND reached_at < $2)::int AS hired,
              count(*) FILTER (WHERE stage = 'Hired' AND reached_at >= $3 AND reached_at < $4)::int AS prev_hired,
              count(*) FILTER (WHERE stage = 'Rejected' AND reached_at >= $1 AND reached_at < $2)::int AS rejected,
              count(*) FILTER (WHERE stage = 'Rejected' AND reached_at >= $3 AND reached_at < $4)::int AS prev_rejected
       FROM public.hrms_application_stage_history`, params),
    db.query<{ stage: string; count: number }>(
      `SELECT stage, count(*)::int AS count FROM public.hrms_all_applications WHERE applied_at >= $1 AND applied_at < $2 GROUP BY stage`, params.slice(0, 2)),
    applicantSourcesSummary(range, db),
    hiringPipelineSummary(range, db),
  ]);
  const o = outcomes.rows[0];
  const section = emptySection("Applications", "Applications", "Received, hired and rejected in this period against the previous period");
  section.metrics = [
    metric("Applications received", received.current, received.previous),
    metric("Applications hired", o.hired, o.prev_hired),
    metric("Applications rejected", o.rejected, o.prev_rejected, "count", "none"),
  ];
  const at = (stage: string) => stages.rows.find((row) => row.stage === stage)?.count ?? 0;
  section.tables = [
    { title: "Where this period's Applications stand now", asOf: true, columns: ["Stage", "Applications", "% of received"],
      rows: STAGES.map((stage) => [stage === "New" ? "New (Applied)" : stage, at(stage), `${(share(at(stage), received.current) ?? 0).toFixed(1)}%`]) },
    { title: "How far they got", columns: ["Reached", "Applications", "% of received"],
      rows: [["Screening", pipeline.screening], ["Interview", pipeline.interview], ["Offer", pipeline.offer], ["Hired", pipeline.hired]]
        .map(([label, n]) => [label, n, `${(share(Number(n), pipeline.applied) ?? 0).toFixed(1)}%`]) },
    { title: "Where applicants come from", columns: ["Source", "Applications", "% of received", "Hired"],
      rows: sources.map((s) => [s.source, s.count, `${(share(s.count, received.current) ?? 0).toFixed(1)}%`, s.hired]) },
  ];
  return section;
}
