import { randomUUID } from "node:crypto";
import { AccountRequestError, type AccountRequestInput } from "./account-requests";
import { buildAuditEvent, deliverAuditEvents, type AuditDatabase } from "./audit";
import type { PortalId } from "./portal/account-requests";
import type { Staff } from "./portal/client";

/** Most hires one bulk send takes. A request is one Portal call each, so the batch stays small enough to finish and to read. */
export const BULK_LIMIT = 25;
export const BULK_LIMIT_MESSAGE = `Select up to ${BULK_LIMIT} at a time.`;

export type BulkHireInput = { employeeId: number; workEmail: string; neededFrom?: string };
export type BulkGroupInput = { roleId: PortalId; moduleIds: PortalId[]; hires: BulkHireInput[] };
export type BulkInput = { groups: BulkGroupInput[]; note?: string };

export type BulkReason = "email-taken" | "unavailable" | "conflict" | "validation" | "not-found" | "failed";
export type BulkOutcome =
  | { employeeId: number; name: string; status: "sent"; reference: string }
  | { employeeId: number; name: string; status: "not-sent"; reason: BulkReason; message: string };
export type BulkResult = { outcomes: BulkOutcome[]; sent: number; notSent: number };

/** What each refusal says beside the hire, in the words the result dialog shows. */
export const BULK_MESSAGES: Record<BulkReason, string> = {
  "email-taken": "That work email is already on another request. Change it and retry.",
  unavailable: "HRMS could not reach the Portal. Retry.",
  conflict: "This person already has an active request, or has started.",
  validation: "Check this hire's details and retry.",
  "not-found": "That Employee record no longer exists.",
  failed: "Something went wrong. Retry.",
};

const isId = (value: unknown): value is PortalId => (typeof value === "string" && value.trim() !== "") || (typeof value === "number" && Number.isFinite(value));

/** Checks the shape: groups and hires present, at most BULK_LIMIT hires, and no Employee record twice. The fields themselves are checked per hire. */
export function validateBulk(raw: unknown): BulkInput {
  const input = (raw && typeof raw === "object" ? raw : {}) as { groups?: unknown; note?: unknown };
  if (!Array.isArray(input.groups) || input.groups.length === 0) throw new AccountRequestError("validation");
  const seen = new Set<number>();
  const groups: BulkGroupInput[] = input.groups.map((entry) => {
    const group = (entry && typeof entry === "object" ? entry : {}) as { roleId?: unknown; moduleIds?: unknown; hires?: unknown };
    if (!Array.isArray(group.hires) || group.hires.length === 0) throw new AccountRequestError("validation");
    const hires = group.hires.map((item) => {
      const hire = (item && typeof item === "object" ? item : {}) as { employeeId?: unknown; workEmail?: unknown; neededFrom?: unknown };
      if (typeof hire.employeeId !== "number" || !Number.isInteger(hire.employeeId) || hire.employeeId <= 0 || seen.has(hire.employeeId)) throw new AccountRequestError("validation");
      seen.add(hire.employeeId);
      return { employeeId: hire.employeeId, workEmail: typeof hire.workEmail === "string" ? hire.workEmail : "", neededFrom: typeof hire.neededFrom === "string" ? hire.neededFrom : undefined };
    });
    return { roleId: isId(group.roleId) ? group.roleId : "", moduleIds: Array.isArray(group.moduleIds) ? group.moduleIds.filter(isId) : [], hires };
  });
  if (seen.size > BULK_LIMIT) throw new AccountRequestError("validation", {}, { status: "limit" });
  return { groups, note: typeof input.note === "string" ? input.note : undefined };
}

/** The first problem a refusal carries, else the generic line: a bad email says which field is wrong. */
function messageFor(error: AccountRequestError, reason: BulkReason) {
  return reason === "validation" ? Object.values(error.problems).find(Boolean) ?? BULK_MESSAGES.validation : BULK_MESSAGES[reason];
}

type Actor = Pick<Staff, "id" | "username" | "name">;

/**
 * Sends one Account request per hire, oldest start date first, each through the single-request path so each has its own authorisation,
 * checks, row and Portal call: one refusal never stops or undoes another. Then records ONE Audit event with counts only (never names,
 * emails or the note).
 */
export async function sendBulk(args: {
  db: AuditDatabase; staff: Actor; input: BulkInput;
  requestOne: (employeeId: number, input: AccountRequestInput) => Promise<{ reference: string }>;
}): Promise<BulkResult> {
  const { db, staff, input, requestOne } = args;
  const ids = input.groups.flatMap((group) => group.hires.map((hire) => hire.employeeId));
  const { rows: known } = await db.query<{ id: number; name: string; startDate: string }>(
    `SELECT id, full_name AS name, start_date::text AS "startDate" FROM public.hrms_employees WHERE id IN (${ids.map((_, i) => `$${i + 1}`).join(",")})`, ids);
  const byId = new Map(known.map((row) => [row.id, row]));
  const start = (id: number) => byId.get(id)?.startDate ?? "9999-12-31";
  const queue = input.groups.flatMap((group) => group.hires.map((hire) => ({ group, hire })))
    .sort((a, b) => start(a.hire.employeeId).localeCompare(start(b.hire.employeeId)) || a.hire.employeeId - b.hire.employeeId);
  const outcomes: BulkOutcome[] = [];
  for (const { group, hire } of queue) {
    const name = byId.get(hire.employeeId)?.name ?? "Unknown hire";
    try {
      const sent = await requestOne(hire.employeeId, { workEmail: hire.workEmail, roleId: group.roleId, moduleIds: group.moduleIds, neededFrom: hire.neededFrom, note: input.note });
      outcomes.push({ employeeId: hire.employeeId, name, status: "sent", reference: sent.reference });
    } catch (error) {
      // A refused session ends the whole send; every other refusal belongs to this hire alone.
      if (error instanceof AccountRequestError && (error.reason === "denied" || error.reason === "invalid")) throw error;
      const known = error instanceof AccountRequestError ? error.reason : undefined;
      const reason: BulkReason = known === "email-taken" || known === "unavailable" || known === "conflict" || known === "validation" || known === "not-found" ? known : "failed";
      if (!(error instanceof AccountRequestError)) console.error("Bulk account request failed for one hire", { employeeId: hire.employeeId });
      outcomes.push({ employeeId: hire.employeeId, name, status: "not-sent", reason, message: error instanceof AccountRequestError ? messageFor(error, reason) : BULK_MESSAGES.failed });
    }
  }
  const sent = outcomes.flatMap((outcome) => (outcome.status === "sent" ? [outcome] : []));
  const result = { outcomes, sent: sent.length, notSent: outcomes.length - sent.length };
  if (sent.length) await recordBulk(db, staff, sent.length, result.notSent, sent[0].reference);
  return result;
}

async function recordBulk(db: AuditDatabase, staff: Actor, requested: number, notSent: number, firstReference: string) {
  const { id, event } = buildAuditEvent({
    module: "Employee Information", action: "account_request.bulk_requested", staff, idempotencyKey: randomUUID(),
    target: { type: "account_request", id: firstReference, display_name: `${requested} account requests` },
    description: `${staff.name} requested ${requested} user accounts in bulk.`,
    metadata: { requested_count: requested, not_sent_count: notSent },
  });
  await db.query(`INSERT INTO public.hrms_audit_outbox (id, payload) VALUES ($1, $2::jsonb) ON CONFLICT (id) DO NOTHING`, [id, JSON.stringify(event)]);
  await deliverAuditEvents(db, id);
}
