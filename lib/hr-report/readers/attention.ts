import { database, type Database } from "../../database";
import { needsAttentionSummary } from "../../dashboard-data";
import { emptySection, type ReportSection } from "../types";

/** Needs attention, as of the report and counts only. Each row is shown only when that Staff member holds the Module that owns it. */
export async function attentionSection(pages: readonly string[], now: Date, db: Database = database): Promise<Omit<ReportSection, "id">> {
  const n = await needsAttentionSummary(now, db);
  const rows: [string, number][] = [];
  if (pages.includes("/applicants")) rows.push(["Applications to review (New)", n.toReview.count], ["Applications at Interview with none booked", n.toSchedule.count]);
  if (pages.includes("/interviews")) rows.push(["Interviews with no result recorded", n.resultsToRecord]);
  if (pages.includes("/offers")) rows.push(["Offers past the reply-by date", n.offersPastReply.count], ["Offers with a requested document outstanding", n.missingDocuments]);
  if (pages.includes("/employee-information")) rows.push(["Employees whose access cut-off is unconfirmed", n.accessPending ?? 0], ["Employees suspended in the Portal, notice open", n.portalSuspended ?? 0]);
  const section = emptySection("Dashboard", "Needs attention", "What Staff should act on, as of the report");
  section.tables = [{ title: "Open items", asOf: true, columns: ["Item", "Count"], rows }];
  return section;
}
