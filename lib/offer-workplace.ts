import type { Database } from "./database";
import { auditStep, deliverAuditEvents } from "./audit";
import { OfferError } from "./offers";
import type { Staff } from "./portal/client";
import { resolveOfferWorkplace } from "./workplaces/resolve";

/** The open workplaces a Draft Offer can be moved to, POS stores and bazaars first. */
export async function offerWorkplaceNames(db: Database): Promise<string[]> {
  return (await db.query<{ name: string }>(`SELECT name FROM public.hrms_workplaces WHERE is_active ORDER BY source DESC, lower(name)`)).rows.map((row) => row.name);
}

/** Checks the typed workplace before anything is saved. Validation when it is not an open workplace (or the Offer's current one). */
export async function checkOfferWorkplace(db: Database, offerId: number, typed: string) {
  const resolved = await resolveOfferWorkplace(db, offerId, typed);
  if (!resolved) throw new OfferError("validation");
  return resolved;
}

/**
 * Moves a Draft Offer to a workplace: its id and name, and one Audit event (ids only). Only a Draft changes; once sent the Offer keeps the workplace it
 * was sent with. False when nothing changed (same workplace, or the Offer is no longer a Draft).
 */
export async function changeDraftWorkplace(db: Database, staff: Pick<Staff, "id" | "username" | "name">, offerId: number, workplace: { name: string; workplaceId: number }): Promise<boolean> {
  const audit = auditStep({
    module: "Recruitment and Hiring", action: "offer.workplace_changed", staff, target: { type: "offer", id: String(offerId), display_name: `Offer ${offerId}` },
    description: `${staff.name} changed the workplace on a Draft Offer.`, metadata: { offer_id: offerId, workplace_id: workplace.workplaceId },
  }, 4, "changed src");
  const { rows } = await db.query<{ done: boolean }>(`
    WITH changed AS (
      UPDATE public.hrms_offers SET branch = $2, workplace_id = $3, updated_at = clock_timestamp()
      WHERE id = $1 AND status = 'Draft' AND (workplace_id IS DISTINCT FROM $3 OR branch <> $2) RETURNING id
    ), audited AS (${audit.sql})
    SELECT EXISTS (SELECT 1 FROM changed) AS done`, [offerId, workplace.name, workplace.workplaceId, ...audit.values]);
  if (!rows[0].done) return false;
  await deliverAuditEvents(db, audit.id);
  return true;
}
