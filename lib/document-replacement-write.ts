import type { Database } from "./database";
import { auditStep, deliverAuditEvents } from "./audit";
import { cleanReasonDetail, cleanReplacementMessage, replacementEmail, replacementSummary, type ReplacementInput } from "./document-replacement";
import { documentLabel, type DocumentType } from "./offer-documents";
import type { Staff } from "./portal/client";

type Actor = Pick<Staff, "id" | "username" | "name">;
type Facts = { applicantName: string; applicantEmail: string; role: string };

/** An Offer can have its documents replaced while its Application is at the Offer stage: not Hired, Rejected or Withdrawn, and not forfeited. */
const OPEN_OFFER = `o.status IN ('Sent', 'Accepted') AND a.stage = 'Offer' AND o.forfeited_at IS NULL`;

/**
 * Asks for a new file of one document, in one statement or not at all: the request, the Offer's history, the Audit event and, when chosen,
 * the Applicant's email. The current file stays current until the new one comes in. False when nothing changed: the Offer moved on or the
 * document already has an open request.
 */
export async function requestReplacement(db: Database, staff: Actor, offerId: number, input: ReplacementInput, facts: Facts): Promise<boolean> {
  const detail = input.reason === "other" ? cleanReasonDetail(input.reasonDetail) : null;
  const message = cleanReplacementMessage(input.message) || null;
  const email = replacementEmail({ ...facts, ...input, reasonDetail: detail ?? undefined, message: message ?? undefined });
  const values: unknown[] = [offerId, input.type, input.reason, detail, message, input.dueDate, staff.name,
    replacementSummary(input.type, input.reason, detail, input.dueDate), input.emailApplicant,
    JSON.stringify({ to: facts.applicantEmail, app: "careers", title: email.title, body: email.body })];
  // Ids and fixed vocabulary only: never the reason text, message, name or file.
  const audit = auditStep({
    module: "Recruitment and Hiring", action: "offer.document_replacement_requested", staff,
    target: { type: "offer", id: String(offerId), display_name: `Offer ${offerId}` },
    description: `${staff.name} asked for a new file of an Offer document.`,
  }, values.length + 1, "req src", `jsonb_build_object('metadata', jsonb_build_object('offer_id', src.offer_id, 'request_id', src.id, 'document_type', $2::text, 'reason', $3::text, 'applicant_emailed', $9::boolean))`);
  values.push(...audit.values);
  const { rows } = await db.query<{ done: boolean }>(`
    WITH ok AS (
      SELECT o.id FROM public.hrms_offers o JOIN public.hrms_all_applications a ON a.id = o.application_id WHERE o.id = $1 AND ${OPEN_OFFER}
    ), req AS (
      INSERT INTO public.hrms_document_replacement_requests (offer_id, document_type, reason, reason_detail, message, due_date, requested_by_name)
      SELECT id, $2, $3, $4, $5, $6::date, $7 FROM ok ON CONFLICT DO NOTHING RETURNING id, offer_id
    ), activity AS (
      INSERT INTO public.hrms_offer_activity (offer_id, kind, actor_name, detail) SELECT offer_id, 'replacement-requested', $7, $8 FROM req RETURNING id, offer_id
    ), queued AS (
      INSERT INTO public.hrms_offer_emails (id, offer_id, payload) SELECT 'offer.replace:' || offer_id || ':' || id, offer_id, $10::jsonb FROM activity WHERE $9::boolean
    ), audited AS (${audit.sql})
    SELECT EXISTS (SELECT 1 FROM req) AS done`, values);
  if (!rows[0].done) return false;
  await deliverAuditEvents(db, audit.id);
  return true;
}

/** Cancels an open request. The file stays as it is. False when it was not open (already resubmitted or cancelled). */
export async function cancelReplacement(db: Database, staff: Actor, offerId: number, requestId: number): Promise<boolean> {
  const values: unknown[] = [offerId, requestId, staff.name];
  const audit = auditStep({
    module: "Recruitment and Hiring", action: "offer.document_replacement_cancelled", staff,
    target: { type: "offer", id: String(offerId), display_name: `Offer ${offerId}` },
    description: `${staff.name} cancelled a request for a new file.`,
  }, values.length + 1, "cancelled src", `jsonb_build_object('metadata', jsonb_build_object('offer_id', src.offer_id, 'request_id', src.id, 'document_type', src.document_type))`);
  values.push(...audit.values);
  const { rows } = await db.query<{ done: boolean }>(`
    WITH cancelled AS (
      UPDATE public.hrms_document_replacement_requests SET status = 'cancelled', resolved_at = clock_timestamp(), resolved_by_name = $3
      WHERE id = $2 AND offer_id = $1 AND status = 'open' RETURNING id, offer_id, document_type
    ), activity AS (
      INSERT INTO public.hrms_offer_activity (offer_id, kind, actor_name, detail)
      SELECT offer_id, 'replacement-cancelled', $3, CASE document_type ${(["resume", "valid-id", "nbi", "health", "sss", "philhealth", "pagibig"] as DocumentType[]).map((type) => `WHEN '${type}' THEN '${documentLabel(type)}'`).join(" ")} END FROM cancelled
    ), audited AS (${audit.sql})
    SELECT EXISTS (SELECT 1 FROM cancelled) AS done`, values);
  if (!rows[0].done) return false;
  await deliverAuditEvents(db, audit.id);
  return true;
}

export type PreviousFile = { fileRef: string; fileName: string | null; source: "application" | "upload" } | null;

/**
 * The steps that make a new upload resolve an open request: the request becomes resubmitted, the file it replaced is kept as staff-only
 * history and the Offer's history says so. They join the upload's own statement (after its `saved` step), so all of it commits or none;
 * with no open request they do nothing. `first` is the number of the first of the four values returned.
 */
export function resubmitSteps(first: number, type: DocumentType, previous: PreviousFile, actorName: string) {
  const [ref, name, source, actor] = [first, first + 1, first + 2, first + 3].map((n) => `$${n}`);
  return {
    values: [previous?.fileRef ?? null, previous?.fileName ?? null, previous?.source ?? null, actorName],
    sql: `, resolved AS (
      UPDATE public.hrms_document_replacement_requests r SET status = 'resubmitted', resolved_at = clock_timestamp(), resolved_by_name = ${actor}
      WHERE r.offer_id IN (SELECT offer_id FROM saved) AND r.document_type = $2 AND r.status = 'open' RETURNING r.id, r.offer_id
    ), archived AS (
      INSERT INTO public.hrms_document_file_history (offer_id, document_type, file_ref, file_name, source, request_id)
      SELECT offer_id, $2, ${ref}::text, ${name}::text, ${source}::text, id FROM resolved WHERE ${ref}::text IS NOT NULL
    ), resubmitted AS (
      INSERT INTO public.hrms_offer_activity (offer_id, kind, actor_name, detail) SELECT offer_id, 'replacement-resubmitted', ${actor}, '${documentLabel(type)}' FROM resolved
    )`,
  };
}
