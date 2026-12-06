import type { Database } from "./database";
import { daysOverdue, type DocumentDeadline } from "./offer-deadline";

/**
 * An Offer's document deadline, read from its Requested documents. It is overdue only on an Accepted Offer that is
 * still at the Offer Stage, was not forfeited and still has documents missing.
 */
export async function readDeadline(db: Database, offerId: number, facts: { status: string; stage: string; submitted: number; total: number }, today: string): Promise<DocumentDeadline> {
  const [{ rows: due }, { rows: extended }] = await Promise.all([
    db.query<{ dueDate: string | null; forfeited: boolean }>(`
      SELECT max(d.due_date) FILTER (WHERE d.status = 'Requested')::text AS "dueDate", (o.forfeited_at IS NOT NULL) AS forfeited
      FROM public.hrms_offers o LEFT JOIN public.hrms_offer_documents d ON d.offer_id = o.id
      WHERE o.id = $1 GROUP BY o.id`, [offerId]),
    db.query<{ previousDueDate: string; newDueDate: string; remark: string; actorName: string; extendedAt: string; emailed: boolean }>(`
      SELECT previous_due_date::text AS "previousDueDate", new_due_date::text AS "newDueDate", remark, actor_name AS "actorName",
        extended_at AS "extendedAt", email_applicant AS emailed
      FROM public.hrms_offer_deadline_extensions WHERE offer_id = $1`, [offerId]),
  ]);
  const dueDate = due[0]?.dueDate ?? null;
  const open = facts.status === "Accepted" && facts.stage === "Offer" && !due[0]?.forfeited && facts.submitted < facts.total;
  const days = open ? daysOverdue(dueDate, today) : 0;
  return {
    dueDate, daysOverdue: days, overdue: days > 0,
    extension: extended[0] ? { ...extended[0], extendedAt: new Date(extended[0].extendedAt) } : null,
  };
}
