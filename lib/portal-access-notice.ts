import { database, type Database } from "./database";
import { accessFor } from "./portal/access";

export const NOTICE_STATES = ["deactivated", "scheduled", "reactivated"] as const;
export type NoticeState = (typeof NOTICE_STATES)[number];

export class PortalNoticeError extends Error {
  constructor(public readonly reason: "validation" | "denied" | "invalid" | "unavailable" | "not-found") { super(`Portal access notice: ${reason}`); }
}

export type PortalNotice = { id: string; reference: string | null; workEmail: string; state: NoticeState; cutOffAt: string | null; reason: string | null; actor: string; occurredAt: string };

/** What the banner shows. The Portal's remark is never part of a notice, so it is never here. */
export type ActiveNotice = { state: Exclude<NoticeState, "reactivated">; cutOffAt: string | null; reason: string | null; actor: string; occurredAt: string };

const text = (value: unknown, max: number) => (typeof value === "string" && value.trim() !== "" && value.length <= max ? value.trim() : null);
const moment = (value: unknown) => {
  const when = typeof value === "string" ? new Date(value) : null;
  const year = when?.getUTCFullYear();
  return when && !Number.isNaN(when.getTime()) && year! >= 2000 && year! <= 2100 ? when.toISOString() : null;
};

/** The notice as HRMS understands it, or a validation error. Any other field in the body (a remark, for one) is ignored and never kept. */
export function parseNotice(body: unknown): PortalNotice {
  const raw = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const id = text(raw.id, 100);
  const workEmail = text(raw.workEmail, 254);
  const state = NOTICE_STATES.find((s) => s === raw.state);
  const actor = text(raw.actor, 200);
  const occurredAt = moment(raw.occurredAt);
  const reference = raw.reference === null || raw.reference === undefined ? null : typeof raw.reference === "string" && /^RQ-\d{4,9}$/.test(raw.reference) ? raw.reference : undefined;
  const cutOffAt = raw.cutOffAt === null || raw.cutOffAt === undefined ? null : moment(raw.cutOffAt);
  const reason = raw.reason === null || raw.reason === undefined ? null : text(raw.reason, 60);
  if (!id || !workEmail || !workEmail.includes("@") || !state || !actor || !occurredAt || reference === undefined || (raw.cutOffAt != null && !cutOffAt) || (raw.reason != null && !reason)) throw new PortalNoticeError("validation");
  return { id, reference, workEmail, state, cutOffAt, reason, actor, occurredAt };
}

// One statement, so a delivery is applied or not at all. The Employee is found by Account request reference first, then by work email
// (case-insensitive), newest request first. Only a strictly newer notice replaces the stored one, so a repeat (same id, same moment) and
// a late older one change nothing; a newer one also brings the banner back after HR dismissed the old one.
const APPLY = `
WITH target AS (
  SELECT employee_id FROM (
    SELECT employee_id, 0 AS rank, created_at FROM public.hrms_account_requests WHERE $2::text IS NOT NULL AND reference = $2::text
    UNION ALL
    SELECT employee_id, 1 AS rank, created_at FROM public.hrms_account_requests WHERE lower(work_email) = lower($3::text)
  ) found ORDER BY rank, created_at DESC LIMIT 1
), applied AS (
  INSERT INTO public.hrms_portal_access_notices AS n (employee_id, notice_id, state, cut_off_at, reason, actor, occurred_at)
  SELECT employee_id, $1, $4, $5::timestamptz, $6, $7, $8::timestamptz FROM target
  ON CONFLICT (employee_id) DO UPDATE SET notice_id = EXCLUDED.notice_id, state = EXCLUDED.state, cut_off_at = EXCLUDED.cut_off_at,
    reason = EXCLUDED.reason, actor = EXCLUDED.actor, occurred_at = EXCLUDED.occurred_at, dismissed_at = NULL, received_at = clock_timestamp()
  WHERE n.occurred_at < EXCLUDED.occurred_at
  RETURNING employee_id
)
SELECT (SELECT count(*) FROM target)::int AS matched, (SELECT count(*) FROM applied)::int AS applied`;

/** Stores the Portal's notices. Idempotent; an unmatched notice is ignored, and a valid delivery is always answered 2xx. */
export function portalNoticeReceiver(db: Database = database) {
  return {
    async receive(body: unknown): Promise<{ matched: boolean }> {
      const n = parseNotice(body);
      const { rows } = await db.query<{ matched: number }>(APPLY, [n.id, n.reference, n.workEmail, n.state, n.cutOffAt, n.reason, n.actor, n.occurredAt]);
      return { matched: rows[0].matched > 0 };
    },
  };
}

/** The notice the banner shows: a suspension HR has not dismissed. */
export async function readActiveNotice(db: Database, employeeId: number): Promise<ActiveNotice | null> {
  const { rows } = await db.query<ActiveNotice>(`SELECT state, cut_off_at::text AS "cutOffAt", reason, actor, occurred_at::text AS "occurredAt"
    FROM public.hrms_portal_access_notices WHERE employee_id = $1 AND state <> 'reactivated' AND dismissed_at IS NULL`, [employeeId]);
  return rows[0] ?? null;
}

/** Employees with a suspension notice HR has not dismissed: the Needs attention count. */
export async function countActiveNotices(db: Database): Promise<number> {
  const { rows } = await db.query<{ count: number }>(`SELECT count(*)::int AS count FROM public.hrms_portal_access_notices WHERE state <> 'reactivated' AND dismissed_at IS NULL`);
  return rows[0].count;
}

const validId = (id: unknown): id is number => Number.isInteger(id) && (id as number) > 0 && (id as number) <= 2_147_483_647;

/** Reading and dismissing one Employee's notice. The Staff member must hold Employee Information, checked with the Portal on every call. */
export function employeePortalNoticeFor(sessionHandle: string | undefined, db: Database = database) {
  async function authorise() {
    const access = await accessFor(sessionHandle).check("Employee Information");
    if (access.decision !== "allowed") throw new PortalNoticeError(access.decision);
  }
  return {
    async active(employeeId: number): Promise<ActiveNotice | null> {
      await authorise();
      if (!validId(employeeId)) throw new PortalNoticeError("validation");
      return readActiveNotice(db, employeeId);
    },
    /** Hides the banner until a newer notice arrives. Employee status is never touched. */
    async dismiss(employeeId: number): Promise<void> {
      await authorise();
      if (!validId(employeeId)) throw new PortalNoticeError("validation");
      await db.query(`UPDATE public.hrms_portal_access_notices SET dismissed_at = clock_timestamp() WHERE employee_id = $1 AND state <> 'reactivated' AND dismissed_at IS NULL`, [employeeId]);
    },
  };
}
