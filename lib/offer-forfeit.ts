import type { Database } from "./database";
import { auditStep, deliverAuditEvents } from "./audit";
import { FORFEIT_REASON, cleanRemark, forfeitEmail } from "./offer-deadline";
import type { Staff } from "./portal/client";

type Facts = { applicantName: string; applicantEmail: string; role: string; submitted: number; usedExtension: boolean; remark?: string };

/**
 * Forfeits an Accepted Offer whose documents are incomplete, in one statement or not at all: the Offer is marked forfeited, the Application
 * becomes Rejected with the fixed reason (history and stage activity included, so the Dashboard counts a decided Offer that was not accepted),
 * the history is written, the applicant's email is queued and the Audit event is queued. False when nothing changed.
 */
export async function runForfeit(db: Database, staff: Pick<Staff, "id" | "username" | "name">, offerId: number, facts: Facts): Promise<boolean> {
  const email = forfeitEmail({ applicantName: facts.applicantName, role: facts.role });
  const values: unknown[] = [offerId, staff.name, FORFEIT_REASON, JSON.stringify({ to: facts.applicantEmail, app: "careers", title: email.title, body: email.body }), cleanRemark(facts.remark) || null];
  // Ids, counts and flags only: no name, email, remark or file.
  const audit = auditStep({
    module: "Recruitment and Hiring", action: "offer.forfeited", staff,
    target: { type: "offer", id: String(offerId), display_name: `Offer ${offerId}` },
    description: `${staff.name} forfeited an Offer because its documents were not submitted.`,
    metadata: { offer_id: offerId, documents_submitted: facts.submitted, extension_used: facts.usedExtension },
  }, values.length + 1, "forfeited src");
  values.push(...audit.values);
  const { rows } = await db.query<{ done: boolean }>(`
    WITH forfeited AS (
      UPDATE public.hrms_offers o SET forfeited_at = clock_timestamp(), forfeit_remark = $5, updated_at = clock_timestamp()
      FROM public.hrms_all_applications a
      WHERE o.id = $1 AND o.status = 'Accepted' AND o.forfeited_at IS NULL AND a.id = o.application_id AND a.stage = 'Offer'
      RETURNING o.id, o.application_id
    ), moved_careers AS (
      UPDATE public.applications SET status = 'Rejected', updated_at = statement_timestamp()
      WHERE id = (SELECT application_id FROM forfeited) AND status = 'Offer' RETURNING id, updated_at
    ), moved_manual AS (
      UPDATE public.hrms_manual_applications SET status = 'Rejected', updated_at = statement_timestamp()
      WHERE id = (SELECT application_id FROM forfeited) AND status = 'Offer' RETURNING id, updated_at
    ), moved AS (
      SELECT * FROM moved_careers UNION ALL SELECT * FROM moved_manual
    ), history AS (
      INSERT INTO public.hrms_application_stage_history (application_id, stage, reached_at) SELECT id, 'Rejected', updated_at FROM moved
    ), stage_activity AS (
      INSERT INTO public.hrms_application_activity (application_id, from_stage, to_stage, actor_name, reason, occurred_at)
      SELECT id, 'Offer', 'Rejected', $2, $3, updated_at FROM moved
    ), activity AS (
      INSERT INTO public.hrms_offer_activity (offer_id, kind, actor_name, detail)
      SELECT id, 'forfeited', $2, 'Documents not submitted' || COALESCE(' · ' || $5::text, '') FROM forfeited RETURNING id, offer_id
    ), queued AS (
      INSERT INTO public.hrms_offer_emails (id, offer_id, payload) SELECT 'offer.forfeit:' || offer_id, offer_id, $4::jsonb FROM activity
    ), audited AS (${audit.sql})
    SELECT EXISTS (SELECT 1 FROM forfeited) AS done`, values);
  if (!rows[0].done) return false;
  await deliverAuditEvents(db, audit.id);
  return true;
}
