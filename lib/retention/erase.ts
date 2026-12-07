import { database, type Database } from "../database";
import { queueAuditedChange } from "../audit";
import { manilaDate } from "../employee-activation";
import { EMPLOYMENT_END_SQL } from "../employment-end";
import { accessFor } from "../portal/access";
import { careersAccountErase, type CareersErase } from "./careers-erase";
import { retentionConfig, type RetentionConfig } from "./config";
import { ERASE_ROLES, SEPARATED_STATUSES, erasedNote, eraseProblem, keptUntil, type EraseInput, type Requester } from "./erase-terms";
import { holdLookup } from "./holds";
import { HOLD_MODULE, type HoldKind } from "./holds-terms";
import { RETENTION_RULES } from "./rules";
import { eraseRetentionRecord, type DeleteFile } from "./routine";
import { gatewayDeleteFile } from "../retention-job";

export class EraseError extends Error {
  constructor(public readonly reason: "denied" | "invalid" | "unavailable" | "role" | "validation" | "not-found" | "active" | "held" | "nothing-left" | "failed", public readonly problem?: string) {
    super(`Erase personal data: ${reason}`);
  }
}

/** What the result dialog shows. Counts and dates only. */
export type EraseResult = {
  kind: HoldKind; filesDeleted: number; keptUntil: string | null; careersAccount: "none" | "removed" | "pending"; erasedByName: string; erasedOn: string;
};

const RULES_FOR = (kind: HoldKind) => RETENTION_RULES.filter((rule) => rule.holdKind === kind);
const validId = (id: unknown): id is string => typeof id === "string" && /^-?[0-9]{1,10}$/.test(id) && Math.abs(Number(id)) <= 2_147_483_648;
const target = (kind: HoldKind, id: string) => ({ type: kind, id, display_name: `${kind === "employee" ? "Employee" : "Applicant"} ${id}` });
const SYSTEM_ACTOR = { type: "system", id: "retention-job", display_name: "Retention job" };

/**
 * Erase personal data now, from a Data request (#633). Only Super Admin, HRMS Manager and Admin who hold the record's Module may do it, checked with the
 * Portal on every call. A separated Employee or a Rejected or Withdrawn Applicant only, never one with an active hold. It runs the retention routine for
 * that one record, whatever the period, then (for an Applicant) asks Careers to delete the account; if Careers cannot be reached the account stays
 * pending and the nightly job retries. One Audit Event, with the Staff member and counts, never the remark.
 */
export function retentionErasureFor(sessionHandle: string | undefined, db: Database = database, now: () => Date = () => new Date(),
  deleteFile: DeleteFile = gatewayDeleteFile, careers: CareersErase = careersAccountErase, config: () => RetentionConfig = retentionConfig) {
  async function authorise(kind: HoldKind) {
    const access = await accessFor(sessionHandle).check(HOLD_MODULE[kind]);
    if (access.decision !== "allowed") throw new EraseError(access.decision);
    if (!(ERASE_ROLES as readonly string[]).includes(access.staff.role)) throw new EraseError("role");
    return access.staff;
  }

  /** Why this record cannot be erased now, or the date its statutory records stay until (Employees; null for Applicants). */
  async function check(kind: HoldKind, id: string): Promise<string | null> {
    if (kind === "employee") {
      const { rows } = await db.query<{ status: string; ended: string | null; gone: boolean }>(`SELECT e.status, (${EMPLOYMENT_END_SQL})::text AS ended, e.email = '[removed]' AS gone FROM public.hrms_employees e WHERE e.id = $1::int`, [id]);
      if (!rows[0]) throw new EraseError("not-found");
      if (!(SEPARATED_STATUSES as readonly string[]).includes(rows[0].status)) throw new EraseError("active");
      if (rows[0].gone) throw new EraseError("nothing-left");
      return rows[0].ended ? keptUntil(rows[0].ended, config().years.employees) : null;
    }
    const { rows } = await db.query<{ stage: string; gone: boolean }>(`SELECT stage, applicant_name = '[removed]' AS gone FROM public.hrms_all_applications WHERE id = $1::int`, [id]);
    if (!rows[0]) throw new EraseError("not-found");
    if (!["Rejected", "Withdrawn"].includes(rows[0].stage)) throw new EraseError("active");
    if (rows[0].gone) throw new EraseError("nothing-left");
    return null;
  }

  async function erase(kind: HoldKind, subjectId: string, input: EraseInput): Promise<EraseResult> {
    if (kind !== "employee" && kind !== "applicant") throw new EraseError("validation");
    const staff = await authorise(kind);
    if (!validId(subjectId)) throw new EraseError("validation");
    const today = manilaDate(now());
    const checked = eraseProblem(input, today);
    if ("problem" in checked) throw new EraseError("validation", checked.problem);
    const until = await check(kind, subjectId);
    if (await holdLookup(db, today)(kind, subjectId)) throw new EraseError("held");

    // The Careers applicant is read first: the Application keeps its link after it is anonymized.
    const applicant = kind === "applicant" && Number(subjectId) > 0
      ? (await db.query<{ applicant_id: string }>(`SELECT applicant_id FROM public.applications WHERE id = $1::int`, [subjectId])).rows[0]?.applicant_id ?? null : null;
    const context = { db, config: config(), now, deleteFile, isHeld: holdLookup(db, today) };
    let filesDeleted = 0;
    let anonymized = 0;
    for (const rule of RULES_FOR(kind)) {
      const { found, counts } = await eraseRetentionRecord(rule, subjectId, context);
      if (!found) continue;
      if (counts.failed > 0) throw new EraseError("failed");
      filesDeleted += counts.filesDeleted; anonymized += counts.anonymized;
    }
    if (anonymized === 0) throw new EraseError("nothing-left");

    const outcome = applicant ? await careers(applicant) : null;
    const state = !applicant ? "none" : outcome === "removed" ? "removed" : "pending";
    const { erase: clean } = checked;
    await queueAuditedChange(db, {
      module: "Employee Information", action: "data_erasure.completed", staff, target: target(kind, subjectId),
      description: `Erased the personal data of ${kind === "employee" ? "an Employee" : "an Applicant"} record on request`,
      metadata: { subject_kind: kind, subject_id: subjectId, requested_by: clean.requestedBy, received_on: clean.receivedOn, anonymized_count: anonymized, files_deleted_count: filesDeleted, careers_account: state },
      idempotencyKey: `data-erasure-${kind}-${subjectId}`,
    }, `INSERT INTO public.hrms_data_erasures (subject_kind, subject_id, requested_by, received_on, remark, erased_by_id, erased_by_name, files_deleted, anonymized, careers_account, careers_applicant_id, careers_removed_at)
      VALUES ($1, $2, $3, $4::date, $5, $6, $7, $8, $9, $10, $11, CASE WHEN $10 = 'removed' THEN clock_timestamp() END) RETURNING id`,
      [kind, subjectId, clean.requestedBy satisfies Requester, clean.receivedOn, clean.remark, staff.id ?? staff.username, staff.name, filesDeleted, anonymized, state, applicant]);
    return { kind, filesDeleted, keptUntil: until, careersAccount: state, erasedByName: staff.name, erasedOn: today };
  }

  /** For the page: whether "Erase personal data now" can be offered for this record, and the note to show, or why not. Never throws for a refusal. */
  async function offer(kind: HoldKind, subjectId: string): Promise<EraseOffer> {
    try {
      await authorise(kind);
      if (!validId(subjectId)) throw new EraseError("validation");
      const until = await check(kind, subjectId);
      return { ok: true, note: erasedNote(kind, until) };
    } catch (error) {
      if (!(error instanceof EraseError)) throw error;
      return { ok: false, hint: OFFER_HINT[error.reason] ?? "Not available right now." };
    }
  }

  return { erase, offer };
}

export type EraseOffer = { ok: true; note: string } | { ok: false; hint: string };
const OFFER_HINT: Partial<Record<EraseError["reason"], string>> = {
  denied: "Only Super Admin, HRMS Manager and Admin can erase.", role: "Only Super Admin, HRMS Manager and Admin can erase.",
  active: "Only after the record has ended: an Employee who left, or a Rejected or Withdrawn Applicant.", "nothing-left": "Personal data was already erased.",
  unavailable: "Not available right now.", invalid: "Not available right now.", "not-found": "Not available for this record.",
};

/** The nightly retry: asks Careers again for every account an erasure left pending, and records the removal when it goes through. Returns how many were removed. */
export async function retryPendingCareersErasures(db: Database = database, careers: CareersErase = careersAccountErase): Promise<number> {
  const { rows } = await db.query<{ id: string; kind: HoldKind; subject: string; applicant: string }>(
    `SELECT id::text, subject_kind AS kind, subject_id AS subject, careers_applicant_id AS applicant FROM public.hrms_data_erasures WHERE careers_account = 'pending' ORDER BY id LIMIT 50`);
  let removed = 0;
  for (const row of rows) {
    if ((await careers(row.applicant)) !== "removed") continue;
    const result = await queueAuditedChange(db, {
      module: "Employee Information", action: "data_erasure.careers_account_removed", actor: SYSTEM_ACTOR, target: target(row.kind, row.subject),
      description: "A Careers account left pending by an erasure was removed",
      metadata: { subject_kind: row.kind, subject_id: row.subject }, idempotencyKey: `data-erasure-careers-${row.id}`,
    }, `UPDATE public.hrms_data_erasures SET careers_account = 'removed', careers_removed_at = clock_timestamp() WHERE id = $1::bigint AND careers_account = 'pending' RETURNING id`, [row.id]);
    removed += result.rows.length;
  }
  return removed;
}
