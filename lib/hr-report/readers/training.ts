import { database, type Database } from "../../database";
import type { DashboardRange } from "../../dashboard";
import { share } from "../figures";
import { metric, emptySection, type ReportSection } from "../types";
import { dayParams, periodParams } from "./params";

/**
 * Training: Trainings held (their date has passed and they were not cancelled), cancelled and rescheduled in the range against the previous period; the
 * completion rate (Completed of the results due for held Trainings, Cancelled assignments left out); the outcomes and the average feedback rating.
 * Counts only: no Employee, venue, link or comment. With no Training held, completion is "No data", never 0%.
 */
export async function trainingSection(range: DashboardRange, now: Date, db: Database = database): Promise<Omit<ReportSection, "id">> {
  const days = dayParams(range);
  const today = now.toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
  const held = (a: string, b: string) => `t.cancelled_at IS NULL AND t.training_date BETWEEN ${a}::date AND ${b}::date AND t.training_date < $5::date`;
  const [counts, outcomes, upcoming] = await Promise.all([
    db.query<{ held: number; prev_held: number; cancelled: number; prev_cancelled: number; rescheduled: number; prev_rescheduled: number }>(
      `SELECT count(*) FILTER (WHERE ${held("$1", "$2")})::int AS held, count(*) FILTER (WHERE ${held("$3", "$4")})::int AS prev_held,
              count(*) FILTER (WHERE t.cancelled_at >= $6 AND t.cancelled_at < $7)::int AS cancelled, count(*) FILTER (WHERE t.cancelled_at >= $8 AND t.cancelled_at < $9)::int AS prev_cancelled,
              count(*) FILTER (WHERE t.cancelled_at IS NULL AND t.rescheduled_from IS NOT NULL AND t.training_date BETWEEN $1::date AND $2::date)::int AS rescheduled,
              count(*) FILTER (WHERE t.cancelled_at IS NULL AND t.rescheduled_from IS NOT NULL AND t.training_date BETWEEN $3::date AND $4::date)::int AS prev_rescheduled
       FROM public.hrms_trainings t`, [...days, today, ...periodParams(range)]),
    db.query<{ completed: number; absent: number; unmarked: number; prev_completed: number; prev_due: number; rating: number | null; prev_rating: number | null }>(
      `SELECT count(*) FILTER (WHERE a.status = 'Completed' AND ${held("$1", "$2")})::int AS completed,
              count(*) FILTER (WHERE a.status = 'Did not attend' AND ${held("$1", "$2")})::int AS absent,
              count(*) FILTER (WHERE a.status = 'Assigned' AND ${held("$1", "$2")})::int AS unmarked,
              count(*) FILTER (WHERE a.status = 'Completed' AND ${held("$3", "$4")})::int AS prev_completed,
              count(*) FILTER (WHERE a.status <> 'Cancelled' AND ${held("$3", "$4")})::int AS prev_due,
              (avg(a.feedback_rating) FILTER (WHERE ${held("$1", "$2")}))::float8 AS rating,
              (avg(a.feedback_rating) FILTER (WHERE ${held("$3", "$4")}))::float8 AS prev_rating
       FROM public.hrms_trainings t JOIN public.hrms_training_assignments a ON a.training_id = t.id`, [...days, today]),
    db.query<{ count: number }>(`SELECT count(*)::int AS count FROM public.hrms_trainings WHERE cancelled_at IS NULL AND training_date >= $1::date`, [today]),
  ]);
  const c = counts.rows[0];
  const o = outcomes.rows[0];
  const due = o.completed + o.absent + o.unmarked;
  const section = emptySection("Training", "Training", "Trainings held, cancelled and rescheduled in this period against the previous period");
  section.metrics = [
    metric("Trainings held", c.held, c.prev_held),
    metric("Trainings cancelled", c.cancelled, c.prev_cancelled, "count", "lower"),
    metric("Trainings rescheduled", c.rescheduled, c.prev_rescheduled, "count", "lower"),
    metric("Training completion", share(o.completed, due), share(o.prev_completed, o.prev_due), "percent"),
    metric("Average feedback rating (1 to 5)", o.rating, o.prev_rating, "decimal"),
  ];
  section.tables = [
    { title: "Results for Trainings held", columns: ["Result", "Assigned employees", "% of results due"],
      rows: [["Completed", o.completed], ["Did not attend", o.absent], ["Not yet marked", o.unmarked]].map(([label, n]) => [label, n, `${(share(Number(n), due) ?? 0).toFixed(1)}%`]) },
    { title: "Still to come", asOf: true, columns: ["Measure", "Trainings"], rows: [["Upcoming Trainings", upcoming.rows[0].count]] },
  ];
  if (due === 0) section.remarks.push("Nothing to show yet: no Training was held in this range.");
  return section;
}
