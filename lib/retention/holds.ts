import { database, type Database } from "../database";
import { queueAuditedChange, type AuditEventInput } from "../audit";
import { manilaDate } from "../employee-activation";
import { accessFor } from "../portal/access";
import { HOLD_KINDS, HOLD_MODULE, holdProblem, type HoldInput, type HoldKind, type HoldSummary } from "./holds-terms";

export class HoldError extends Error {
  constructor(public readonly reason: "denied" | "invalid" | "unavailable" | "validation" | "not-found" | "exists" | "none", public readonly problem?: string) {
    super(`Retention hold: ${reason}`);
  }
}

const SUBJECT_EXISTS = {
  employee: `EXISTS (SELECT 1 FROM public.hrms_employees WHERE id = ($2::text)::bigint)`,
  applicant: `EXISTS (SELECT 1 FROM public.hrms_all_applications WHERE id = ($2::text)::bigint)`,
} as const;
const validKind = (kind: unknown): kind is HoldKind => HOLD_KINDS.includes(kind as HoldKind);
const validId = (id: unknown): id is string => typeof id === "string" && /^-?[0-9]{1,10}$/.test(id) && Math.abs(Number(id)) <= 2_147_483_648;

/** The audit target: the kind and id only. Never the person's name. */
const target = (kind: HoldKind, id: string) => ({ type: kind === "employee" ? "employee" : "applicant", id, display_name: `${kind === "employee" ? "Employee" : "Applicant"} ${id}` });
const SYSTEM_ACTOR = { type: "system", id: "retention-job", display_name: "Retention job" };

/**
 * Placing, lifting and reading retention holds. A Staff member holding Employee Information may hold Employee records and one holding Applications
 * may hold Applicant records, checked with the Portal on every call. Every placement and lift is an Audit Event with the Staff member and no
 * personal data. `now` is injectable so tests control the Manila date.
 */
export function retentionHoldsFor(sessionHandle: string | undefined, db: Database = database, now: () => Date = () => new Date()) {
  async function authorise(kind: HoldKind) {
    if (!validKind(kind)) throw new HoldError("validation");
    const access = await accessFor(sessionHandle).check(HOLD_MODULE[kind]);
    if (access.decision !== "allowed") throw new HoldError(access.decision);
    return access.staff;
  }
  const today = () => manilaDate(now());

  /** Ends every hold whose end date has passed. Also run by the nightly job; safe to repeat. Returns how many it ended. */
  async function expireDue(): Promise<number> {
    const { rows } = await db.query<{ id: string; kind: HoldKind; subject: string }>(
      `SELECT id::text, subject_kind AS kind, subject_id AS subject FROM public.hrms_retention_holds WHERE lifted_at IS NULL AND ends_on < $1::date ORDER BY id`, [today()]);
    let ended = 0;
    for (const hold of rows) {
      const result = await queueAuditedChange(db, {
        module: "Employee Information", action: "retention_hold.expired", actor: SYSTEM_ACTOR, target: target(hold.kind, hold.subject),
        description: `A retention hold on ${hold.kind === "employee" ? "an Employee" : "an Applicant"} record ended on its end date`,
        metadata: { subject_kind: hold.kind, subject_id: hold.subject, has_end_date: true }, idempotencyKey: `retention-hold-expired-${hold.id}`,
      }, `UPDATE public.hrms_retention_holds SET lifted_at = clock_timestamp(), end_kind = 'expired' WHERE id = $1::bigint AND lifted_at IS NULL RETURNING id`, [hold.id]);
      ended += result.rows.length;
    }
    return ended;
  }

  const place = async (kind: HoldKind, subjectId: string, input: HoldInput): Promise<void> => {
    const staff = await authorise(kind);
    if (!validId(subjectId)) throw new HoldError("validation");
    const checked = holdProblem(input, today());
    if ("problem" in checked) throw new HoldError("validation", checked.problem);
    await expireDue();
    const { reason, remark, endsOn } = checked.hold;
    const event: AuditEventInput = {
      module: "Employee Information", action: "retention_hold.placed", staff, target: target(kind, subjectId),
      description: `Placed a retention hold on ${kind === "employee" ? "an Employee" : "an Applicant"} record`,
      metadata: { subject_kind: kind, subject_id: subjectId, has_end_date: endsOn !== null },
    };
    try {
      const { rows } = await queueAuditedChange<{ id: string }>(db, event, `INSERT INTO public.hrms_retention_holds (subject_kind, subject_id, reason, remark, placed_by_id, placed_by_name, ends_on)
        SELECT $1::text, $2::text, $3::text, $4::text, $5::text, $6::text, $7::date WHERE ${SUBJECT_EXISTS[kind]} RETURNING id`, [kind, subjectId, reason, remark, staff.id ?? staff.username, staff.name, endsOn]);
      if (!rows.length) throw new HoldError("not-found");
    } catch (error) {
      if ((error as { code?: string }).code === "23505") throw new HoldError("exists");
      throw error;
    }
  };

  const lift = async (kind: HoldKind, subjectId: string): Promise<void> => {
    const staff = await authorise(kind);
    if (!validId(subjectId)) throw new HoldError("validation");
    await expireDue();
    const { rows } = await queueAuditedChange(db, {
      module: "Employee Information", action: "retention_hold.lifted", staff, target: target(kind, subjectId),
      description: `Lifted the retention hold on ${kind === "employee" ? "an Employee" : "an Applicant"} record`,
      metadata: { subject_kind: kind, subject_id: subjectId, has_end_date: false },
    }, `UPDATE public.hrms_retention_holds SET lifted_at = clock_timestamp(), lifted_by_id = $3, lifted_by_name = $4, end_kind = 'lifted'
      WHERE subject_kind = $1 AND subject_id = $2 AND lifted_at IS NULL RETURNING id`, [kind, subjectId, staff.id ?? staff.username, staff.name]);
    if (!rows.length) throw new HoldError("none");
  };

  /** The active hold on a record, or null. The reason is returned only to Staff who hold the Module. */
  const read = async (kind: HoldKind, subjectId: string): Promise<HoldSummary | null> => {
    await authorise(kind);
    if (!validId(subjectId)) throw new HoldError("validation");
    const { rows } = await db.query<HoldSummary>(`SELECT id::int AS id, placed_by_name AS "placedByName", to_char(placed_at AT TIME ZONE 'Asia/Manila', 'YYYY-MM-DD') AS "placedOn",
      to_char(ends_on, 'YYYY-MM-DD') AS "endsOn", reason, remark FROM public.hrms_retention_holds
      WHERE subject_kind = $1 AND subject_id = $2 AND lifted_at IS NULL AND (ends_on IS NULL OR ends_on >= $3::date)`, [kind, subjectId, today()]);
    return rows[0] ? { id: rows[0].id, placedByName: rows[0].placedByName, placedOn: rows[0].placedOn, endsOn: rows[0].endsOn, reason: rows[0].reason, remark: rows[0].remark } : null;
  };

  return { place, lift, read, expireDue };
}

export type RetentionHolds = ReturnType<typeof retentionHoldsFor>;

/** For the retention routine: whether an active hold sits on this record today. A hold with a passed end date no longer counts. */
export const holdLookup = (db: Database, today: string) => async (kind: HoldKind, id: string) => {
  const { rows } = await db.query<{ held: boolean }>(`SELECT true AS held FROM public.hrms_retention_holds
    WHERE subject_kind = $1 AND subject_id = $2 AND lifted_at IS NULL AND (ends_on IS NULL OR ends_on >= $3::date) LIMIT 1`, [kind, id, today]);
  return rows.length > 0;
};
