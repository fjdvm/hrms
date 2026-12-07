import { randomUUID } from "node:crypto";
import { AccountRequestError } from "./account-requests";
import { BULK_LIMIT } from "./account-request-bulk";
import { buildAuditEvent, deliverAuditEvents, type AuditDatabase } from "./audit";
import type { Staff } from "./portal/client";

export type NoAccountReason = "conflict" | "not-found" | "unavailable" | "failed";
export type NoAccountOutcome =
  | { employeeId: number; name: string; status: "marked" }
  | { employeeId: number; name: string; status: "not-marked"; reason: NoAccountReason; message: string };
export type NoAccountBulkResult = { outcomes: NoAccountOutcome[]; marked: number; notMarked: number };

/** What each refusal says beside the hire, in the words the result dialog shows. */
export const NO_ACCOUNT_MESSAGES: Record<NoAccountReason, string> = {
  conflict: "This person already has an active request, is already marked, or has started.",
  "not-found": "That Employee record no longer exists.",
  unavailable: "HRMS could not save this. Retry.",
  failed: "Something went wrong. Retry.",
};

/** Checks the shape: one to BULK_LIMIT distinct Employee ids. Whether each can be marked is the single action's rule. */
export function validateNoAccountIds(raw: unknown): number[] {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > BULK_LIMIT) throw new AccountRequestError("validation", {}, raw && Array.isArray(raw) && raw.length > BULK_LIMIT ? { status: "limit" } : {});
  const ids = raw.map((id) => (typeof id === "number" && Number.isInteger(id) && id > 0 ? id : 0));
  if (ids.includes(0) || new Set(ids).size !== ids.length) throw new AccountRequestError("validation");
  return ids;
}

type Actor = Pick<Staff, "id" | "username" | "name">;

/**
 * Marks each hire "No account needed" through the single action, so each has its own authorisation, rule and record: one refusal never
 * stops another. Then records ONE Audit event with the count only (never names or ids of people).
 */
export async function markNoAccountBulk(args: { db: AuditDatabase; staff: Actor; ids: number[]; markOne: (employeeId: number) => Promise<void> }): Promise<NoAccountBulkResult> {
  const { db, staff, ids, markOne } = args;
  const { rows } = await db.query<{ id: number; name: string }>(`SELECT id, full_name AS name FROM public.hrms_employees WHERE id IN (${ids.map((_, i) => `$${i + 1}`).join(",")})`, ids);
  const names = new Map(rows.map((row) => [row.id, row.name]));
  const outcomes: NoAccountOutcome[] = [];
  for (const employeeId of ids) {
    const name = names.get(employeeId) ?? "Unknown hire";
    try {
      await markOne(employeeId);
      outcomes.push({ employeeId, name, status: "marked" });
    } catch (error) {
      // A refused session ends the whole action; every other refusal belongs to this hire alone.
      if (error instanceof AccountRequestError && (error.reason === "denied" || error.reason === "invalid")) throw error;
      const known = error instanceof AccountRequestError ? error.reason : undefined;
      const reason: NoAccountReason = known === "conflict" || known === "not-found" || known === "unavailable" ? known : "failed";
      if (!(error instanceof AccountRequestError)) console.error("Bulk No account needed failed for one hire", { employeeId });
      outcomes.push({ employeeId, name, status: "not-marked", reason, message: NO_ACCOUNT_MESSAGES[reason] });
    }
  }
  const marked = outcomes.filter((outcome) => outcome.status === "marked").length;
  if (marked) await record(db, staff, marked);
  return { outcomes, marked, notMarked: outcomes.length - marked };
}

async function record(db: AuditDatabase, staff: Actor, count: number) {
  const { id, event } = buildAuditEvent({
    module: "Employee Information", action: "account_request.bulk_no_account_needed", staff, idempotencyKey: randomUUID(),
    target: { type: "onboarding", id: "no-account-needed", display_name: `${count} hires marked no account needed` },
    description: `${staff.name} marked ${count} new hires as needing no account.`,
    metadata: { count },
  });
  await db.query(`INSERT INTO public.hrms_audit_outbox (id, payload) VALUES ($1, $2::jsonb) ON CONFLICT (id) DO NOTHING`, [id, JSON.stringify(event)]);
  await deliverAuditEvents(db, id);
}
