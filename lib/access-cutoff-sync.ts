import { queueAuditedChange, type AuditDatabase } from "./audit";
import { LEASE_MINUTES, backoffMinutes } from "./access-cutoff-backoff";
import { portalAccessCutOff, type AccessCutOffPortal, type CutOffReason, type PortalOutcome } from "./portal/access-cutoff";
import type { Database } from "./database";

type Claimed = {
  employeeId: number; action: "cut" | "withdraw"; moment: string | null; reason: CutOffReason | null; source: "resignation" | "status";
  requestedById: string; requestedByName: string; requestedAt: string; attempts: number; workEmail: string; reference: string | null;
};
export type CutOffSyncResult = { attempted: number; confirmed: number; noAccount: number; pending: number };

/**
 * Takes every unconfirmed cut-off that is due (or one Employee's, ignoring the wait, for Retry now) and holds it for a few minutes
 * so two workers never send the same request. The Employee's work email and, when there is one, the Account request reference
 * of their created account come with it: the Portal finds the User by reference first, then email.
 */
async function claim(db: Database, now: Date, only?: number): Promise<Claimed[]> {
  const { rows } = await db.query<Claimed>(`UPDATE public.hrms_access_cutoffs c SET next_attempt_at = $1::timestamptz + make_interval(mins => $2)
    FROM public.hrms_employees e
    WHERE e.id = c.employee_id AND c.confirmed_at IS NULL AND ($3::int IS NOT NULL OR c.next_attempt_at <= $1::timestamptz) AND ($3::int IS NULL OR c.employee_id = $3)
    RETURNING c.employee_id AS "employeeId", c.action, c.moment::text AS moment, c.reason, c.source, c.requested_by_id AS "requestedById",
      c.requested_by_name AS "requestedByName", c.requested_at::text AS "requestedAt", c.attempts, e.email AS "workEmail",
      (SELECT r.reference FROM public.hrms_account_requests r WHERE r.employee_id = e.id AND r.status IN ('account_created', 'login_sent') ORDER BY r.id DESC LIMIT 1) AS reference`,
    [now.toISOString(), LEASE_MINUTES, only ?? null]);
  return rows;
}

const target = (employeeId: number) => ({ type: "employee", id: String(employeeId), display_name: `Employee ${employeeId}` });

/** Records the Portal's answer for exactly the request that was sent: a newer request in the meantime keeps its own state. */
async function record(db: AuditDatabase, item: Claimed, outcome: PortalOutcome, now: Date): Promise<void> {
  const failed = outcome.kind === "unavailable" || outcome.kind === "refused";
  if (failed) {
    await db.query(`UPDATE public.hrms_access_cutoffs SET attempts = attempts + 1, last_error = $3,
        next_attempt_at = $4::timestamptz + make_interval(mins => $5)
      WHERE employee_id = $1 AND requested_at::text = $2`,
      [item.employeeId, item.requestedAt, outcome.kind === "refused" ? outcome.code : "unavailable", now.toISOString(), backoffMinutes(item.attempts + 1)]);
    return;
  }
  const noAccount = outcome.kind === "no-account";
  const confirmed = await queueAuditedChange(db, {
    module: "Employee Information", action: "access_cutoff.confirmed", actor: { type: "system", id: "hrms", display_name: "HRMS" }, target: target(item.employeeId),
    description: noAccount ? "The Portal has no account to cut for this Employee." : "The Portal confirmed an access cut-off change.",
    metadata: { employee_id: item.employeeId, kind: item.action, no_account: noAccount },
  }, `UPDATE public.hrms_access_cutoffs SET confirmed_at = $3::timestamptz, no_account = $4, attempts = attempts + 1, last_error = NULL
      WHERE employee_id = $1 AND requested_at::text = $2 AND confirmed_at IS NULL RETURNING employee_id`, [item.employeeId, item.requestedAt, now.toISOString(), noAccount]);
  if (!confirmed.rows.length) {
    // A newer request replaced this one while it was in flight, so its answer may have reached the Portal after the newer call. Send the newer one again to restore the order.
    await db.query(`UPDATE public.hrms_access_cutoffs SET confirmed_at = NULL, no_account = false, next_attempt_at = $3::timestamptz
      WHERE employee_id = $1 AND requested_at::text <> $2`, [item.employeeId, item.requestedAt, now.toISOString()]);
    return;
  }
  if (noAccount) return;
  // The resignation page shows "Access scheduled" only once the Portal holds the cut-off.
  await db.query(item.action === "cut"
    ? `UPDATE public.hrms_resignations SET access_cutoff = 'Scheduled' WHERE employee_id = $1 AND status = 'Active'`
    : `UPDATE public.hrms_resignations SET access_cutoff = 'Withdrawn' WHERE employee_id = $1 AND status = 'Cancelled' AND access_cutoff = 'Scheduled'`, [item.employeeId]);
}

/** One Portal call for one claimed request. Never throws: a failure is recorded and retried later. */
async function deliver(db: Database, portal: AccessCutOffPortal, item: Claimed, now: Date): Promise<PortalOutcome> {
  const who = { reference: item.reference, workEmail: item.workEmail };
  // The first attempt of a cut-off, and a status correction, are Audit Events of their own; the idempotency key keeps a retry from repeating them.
  if (item.attempts === 0 && (item.action === "cut" || item.source === "status")) {
    await queueAuditedChange(db, {
      module: "Employee Information", action: item.action === "cut" ? "access_cutoff.requested" : "access_cutoff.withdrawn",
      staff: { id: item.requestedById, username: item.requestedById, name: item.requestedByName }, target: target(item.employeeId),
      idempotencyKey: `access-cutoff:${item.action}:${item.employeeId}:${item.requestedAt}`,
      description: item.action === "cut" ? `${item.requestedByName} requested an access cut-off.` : `${item.requestedByName} withdrew an access cut-off.`,
      metadata: { employee_id: item.employeeId, kind: item.action, scheduled: item.action === "cut" && Date.parse(item.moment!) > now.getTime() },
    }, `SELECT $1::int AS employee_id`, [item.employeeId]).catch(() => undefined);
  }
  const outcome = await (item.action === "cut"
    ? portal.cut({ ...who, reason: item.reason!, requestedBy: item.requestedByName, cutOffAt: (item.source === "status" ? now : new Date(item.moment!)).toISOString() })
    : portal.withdraw(who)).catch((): PortalOutcome => ({ kind: "unavailable" }));
  await record(db, item, outcome, now).catch(() => undefined);
  return outcome;
}

async function run(db: Database, portal: AccessCutOffPortal, now: Date, only?: number): Promise<CutOffSyncResult> {
  const items = await claim(db, now, only);
  const outcomes: PortalOutcome[] = [];
  for (const item of items) outcomes.push(await deliver(db, portal, item, now));
  const done = (kind: PortalOutcome["kind"]) => outcomes.filter((outcome) => outcome.kind === kind).length;
  return { attempted: items.length, confirmed: done("confirmed"), noAccount: done("no-account"), pending: done("unavailable") + done("refused") };
}

/** Sends every due request, for the cron that retries with backoff. */
export const syncDueAccessCutoffs = (db: Database, portal: AccessCutOffPortal = portalAccessCutOff, now: Date = new Date()) => run(db, portal, now);
/** Sends one Employee's unconfirmed request right away: used straight after a resignation or status change commits, and by Retry now. */
export const syncAccessCutoff = (db: Database, employeeId: number, portal: AccessCutOffPortal = portalAccessCutOff, now: Date = new Date()) => run(db, portal, now, employeeId);
