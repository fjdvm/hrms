import { database, type Database } from "../../database";
import type { DashboardRange } from "../../dashboard";
import { offersSummary, timeToHireSummary } from "../../dashboard-data";
import { share } from "../figures";
import { metric, emptySection, type ReportSection } from "../types";
import { periodParams } from "./params";

/**
 * Offers: sent, decided (accepted or declined, dated by the decision) and hires in the range against the previous period, the acceptance rate, the average
 * time to hire, and the Offers still waiting for a reply as of the report. Offer terms (pay, start date, schedule) are never read.
 */
export async function offersSection(range: DashboardRange, now: Date, db: Database = database): Promise<Omit<ReportSection, "id">> {
  const params = periodParams(range);
  const [decisions, hires, sent, waiting] = await Promise.all([
    offersSummary(range, db),
    timeToHireSummary(range, db),
    db.query<{ current: number; previous: number }>(
      `SELECT count(*) FILTER (WHERE sent_at >= $1 AND sent_at < $2)::int AS current, count(*) FILTER (WHERE sent_at >= $3 AND sent_at < $4)::int AS previous
       FROM public.hrms_offers`, params),
    db.query<{ waiting: number; overdue: number }>(
      `SELECT count(*)::int AS waiting, count(*) FILTER (WHERE o.reply_by < $1::date)::int AS overdue
       FROM public.hrms_offers o JOIN public.hrms_all_applications a ON a.id = o.application_id
       WHERE o.status = 'Sent' AND o.forfeited_at IS NULL AND a.stage = 'Offer'`, [now.toLocaleDateString("en-CA", { timeZone: "Asia/Manila" })]),
  ]);
  const { current: c, previous: p } = decisions;
  const section = emptySection("Offers", "Offers", "Offers sent and decided in this period against the previous period");
  section.metrics = [
    metric("Offers sent", sent.rows[0].current, sent.rows[0].previous),
    metric("Offers accepted", c.accepted, p.accepted),
    metric("Offers declined", c.decided - c.accepted, p.decided - p.accepted, "count", "lower"),
    metric("Offer acceptance", share(c.accepted, c.decided), share(p.accepted, p.decided), "percent"),
    metric("Hires made", hires.current.hires, hires.previous.hires),
    metric("Average time to hire", hires.current.averageDays, hires.previous.averageDays, "days", "lower"),
  ];
  section.tables = [{ title: "Offers waiting for a reply", asOf: true, columns: ["Measure", "Offers"], rows: [["Waiting for a reply", waiting.rows[0].waiting], ["Past the reply-by date", waiting.rows[0].overdue]] }];
  return section;
}
