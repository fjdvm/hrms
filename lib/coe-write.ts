import type { Database } from "./database";
import { auditStep, deliverAuditEvents } from "./audit";
import { COE_STATUSES, type CoeSnapshot } from "./coe-terms";
import type { Staff } from "./portal/client";

type Actor = Pick<Staff, "id" | "username" | "name">;
/** A secure link to create: the hash of its token, when it expires, and the whole email to queue (the link is inside it; it is never stored). */
export type CoeLink = { tokenHash: string; expiresAt: Date; email: string };

const target = (employeeId: number) => ({ type: "employee", id: String(employeeId), display_name: `Employee ${employeeId}` });

/**
 * Issues a certificate in one statement: the certificate with its snapshot, its first secure link, the Activity row, the Audit event and the email
 * queued together or not at all. The PDF is already stored. Issuing again for the same Employee is just another call: it makes a new, separate
 * certificate. Returns the new certificate's id, or null when the Employee is not in a status that can have one. The event carries ids and a flag only.
 */
export async function issueCoe(db: Database, staff: Actor, employeeId: number, snapshot: CoeSnapshot, fileId: string, link: CoeLink): Promise<number | null> {
  const values: unknown[] = [employeeId, snapshot.monthlyPay !== null, JSON.stringify(snapshot), fileId, staff.id ?? staff.username, staff.name,
    link.tokenHash, link.expiresAt.toISOString(), link.email, [...COE_STATUSES]];
  const audit = auditStep({
    module: "Employee Information", action: "certificate_of_employment.issued", staff, target: target(employeeId),
    description: `${staff.name} issued a certificate of employment.`,
  }, values.length + 1, `(SELECT c.id AS coe_id, c.employee_id, c.with_compensation FROM created c) src`,
  `jsonb_build_object('metadata', jsonb_build_object('employee_id', src.employee_id, 'coe_id', src.coe_id, 'with_compensation', src.with_compensation))`);
  values.push(...audit.values);
  const { rows } = await db.query<{ id: number | null }>(`
    WITH target AS (
      SELECT e.id, e.offer_id FROM public.hrms_employees e WHERE e.id = $1 AND e.status = ANY($10::text[]) FOR UPDATE
    ), created AS (
      INSERT INTO public.hrms_coe (employee_id, with_compensation, snapshot, file_id, issued_by_id, issued_by_name)
      SELECT t.id, $2::boolean, $3::jsonb, $4::text, $5::text, $6::text FROM target t RETURNING id, employee_id, with_compensation
    ), link AS (
      INSERT INTO public.hrms_coe_links (coe_id, token_hash, kind, created_by_id, created_by_name, expires_at)
      SELECT c.id, $7::text, 'issued', $5::text, $6::text, $8::timestamptz FROM created c RETURNING id
    ), logged AS (
      INSERT INTO public.hrms_employee_audit (employee_id, actor_id, actor_name, kind, field, new_value)
      SELECT c.employee_id, $5::text, $6::text, 'edit', 'certificateOfEmployment', jsonb_build_object('event', 'issued', 'withCompensation', c.with_compensation) FROM created c
    ), queued AS (
      INSERT INTO public.hrms_offer_emails (id, offer_id, payload) SELECT 'coe.link:' || l.id, t.offer_id, $9::jsonb FROM link l CROSS JOIN target t WHERE t.offer_id IS NOT NULL
    ), audited AS (${audit.sql})
    SELECT (SELECT id FROM created) AS id`, values);
  if (rows[0].id === null) return null;
  await deliverAuditEvents(db, audit.id);
  return rows[0].id;
}

/**
 * Resends a certificate: a new secure link for the SAME certificate, with its own 7 days. Links already sent keep their own expiry. One statement:
 * the link, the Activity row, the Audit event and the email together. False when the certificate is not this Employee's.
 */
export async function resendCoe(db: Database, staff: Actor, employeeId: number, coeId: number, link: CoeLink): Promise<boolean> {
  const values: unknown[] = [employeeId, coeId, staff.id ?? staff.username, staff.name, link.tokenHash, link.expiresAt.toISOString(), link.email, [...COE_STATUSES]];
  const audit = auditStep({
    module: "Employee Information", action: "certificate_of_employment.resent", staff, target: target(employeeId),
    description: `${staff.name} resent a certificate of employment.`,
  }, values.length + 1, `(SELECT t.id AS coe_id, t.employee_id FROM target t) src`,
  `jsonb_build_object('metadata', jsonb_build_object('employee_id', src.employee_id, 'coe_id', src.coe_id))`);
  values.push(...audit.values);
  const { rows } = await db.query<{ done: boolean }>(`
    WITH target AS (
      SELECT c.id, c.employee_id, e.offer_id FROM public.hrms_coe c JOIN public.hrms_employees e ON e.id = c.employee_id
      WHERE c.id = $2 AND c.employee_id = $1 AND e.status = ANY($8::text[]) FOR UPDATE OF c
    ), link AS (
      INSERT INTO public.hrms_coe_links (coe_id, token_hash, kind, created_by_id, created_by_name, expires_at)
      SELECT t.id, $5::text, 'resent', $3::text, $4::text, $6::timestamptz FROM target t RETURNING id
    ), logged AS (
      INSERT INTO public.hrms_employee_audit (employee_id, actor_id, actor_name, kind, field, new_value)
      SELECT t.employee_id, $3::text, $4::text, 'edit', 'certificateOfEmployment', jsonb_build_object('event', 'resent') FROM target t
    ), queued AS (
      INSERT INTO public.hrms_offer_emails (id, offer_id, payload) SELECT 'coe.link:' || l.id, t.offer_id, $7::jsonb FROM link l CROSS JOIN target t WHERE t.offer_id IS NOT NULL
    ), audited AS (${audit.sql})
    SELECT EXISTS (SELECT 1 FROM link) AS done`, values);
  if (!rows[0].done) return false;
  await deliverAuditEvents(db, audit.id);
  return true;
}
