import type { Database } from "./database";
import { auditStep, deliverAuditEvents } from "./audit";
import { cleanRemark, extensionEmail, plural, daysBetween, type ExtensionInput } from "./offer-deadline";
import type { Staff } from "./portal/client";

type Facts = { applicantName: string; applicantEmail: string; role: string; previousDueDate: string };

/**
 * Gives an Accepted Offer its one extension, in one statement: the extension row (its primary key refuses a second), the new due date on every
 * Requested document that is earlier, the Offer's history, the Audit event and, when chosen, the email with the new deadline only.
 * False when nothing changed: the Offer moved on, the deadline changed meanwhile, or another extension won.
 */
export async function extendDeadline(db: Database, staff: Pick<Staff, "id" | "username" | "name">, offerId: number, input: ExtensionInput, facts: Facts): Promise<boolean> {
  const email = extensionEmail({ applicantName: facts.applicantName, role: facts.role, newDueDate: input.newDueDate });
  const days = daysBetween(facts.previousDueDate, input.newDueDate);
  const values: unknown[] = [offerId, facts.previousDueDate, input.newDueDate, cleanRemark(input.remark), staff.name, input.emailApplicant,
    JSON.stringify({ to: facts.applicantEmail, app: "careers", title: email.title, body: email.body })];
  // The event holds ids, a day count and a flag only: never the remark, a name or a document.
  const audit = auditStep({
    module: "Recruitment and Hiring", action: "offer.document_deadline_extended", staff,
    target: { type: "offer", id: String(offerId), display_name: `Offer ${offerId}` },
    description: `${staff.name} extended an Offer's document deadline by ${plural(days, "day")}.`,
    metadata: { offer_id: offerId, extension_days: days, applicant_emailed: input.emailApplicant },
  }, values.length + 1, "extended src");
  values.push(...audit.values);
  const { rows } = await db.query<{ done: boolean }>(`
    WITH ok AS (
      SELECT o.id FROM public.hrms_offers o JOIN public.hrms_all_applications a ON a.id = o.application_id
      WHERE o.id = $1 AND o.status = 'Accepted' AND a.stage = 'Offer' AND o.forfeited_at IS NULL
        AND (SELECT max(d.due_date) FROM public.hrms_offer_documents d WHERE d.offer_id = o.id AND d.status = 'Requested') = $2::date
    ), extended AS (
      INSERT INTO public.hrms_offer_deadline_extensions (offer_id, previous_due_date, new_due_date, remark, actor_name, email_applicant)
      SELECT id, $2::date, $3::date, $4, $5, $6 FROM ok ON CONFLICT (offer_id) DO NOTHING RETURNING offer_id
    ), moved AS (
      UPDATE public.hrms_offer_documents d SET due_date = $3::date
      WHERE d.offer_id IN (SELECT offer_id FROM extended) AND d.status = 'Requested' AND d.due_date < $3::date RETURNING d.offer_id
    ), activity AS (
      INSERT INTO public.hrms_offer_activity (offer_id, kind, actor_name, detail)
      SELECT offer_id, 'document-deadline-extended', $5, to_char($2::date, 'FMDD Mon YYYY') || ' to ' || to_char($3::date, 'FMDD Mon YYYY') FROM extended
      RETURNING id, offer_id
    ), queued AS (
      INSERT INTO public.hrms_offer_emails (id, offer_id, payload)
      SELECT 'offer.deadline:' || offer_id || ':' || id, offer_id, $7::jsonb FROM activity WHERE $6::boolean
    ), audited AS (${audit.sql})
    SELECT EXISTS (SELECT 1 FROM extended) AS done`, values);
  if (!rows[0].done) return false;
  await deliverAuditEvents(db, audit.id);
  return true;
}
