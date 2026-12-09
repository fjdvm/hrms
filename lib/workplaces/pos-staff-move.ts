import type { AuditDatabase } from "../audit";

/** A POS reassignment, as the POS sends it on `POST /api/pos/staff/reassigned` (POS guide `HRMS-BRANCH-SYNC.md`, section 5). */
export type PosStaffMove = { portalUserId: string; branchId: number; previousBranchId: number | null; assignedAt: string };

/** What HRMS did with a reassignment. Every outcome is a 200 for the POS: the call was delivered, and HR fixes the rest in HRMS. */
export type PosStaffMoveOutcome = "moved" | "unchanged" | "not-linked" | "unknown-workplace" | "closed-workplace" | "not-working" | "not-cashier";

export class PosStaffMoveError extends Error {}

const KEYS = ["sentAt", "portalUserId", "branchId", "previousBranchId", "assignedAt"];
const reject = (what: string): never => { throw new PosStaffMoveError(what); };
const isBranchId = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value > 0;
const isTime = (value: unknown): value is string => typeof value === "string" && value.length <= 40 && !Number.isNaN(Date.parse(value));

/** Validates the body strictly: a missing or extra field, or a value of the wrong kind, refuses the whole call. */
export function parsePosStaffMove(body: unknown): PosStaffMove {
  if (!body || typeof body !== "object" || Array.isArray(body)) return reject("the body is not an object");
  const entry = body as Record<string, unknown>;
  if (Object.keys(entry).some((key) => !KEYS.includes(key))) return reject("an unexpected field");
  const { portalUserId, branchId, previousBranchId, assignedAt } = entry;
  if (typeof portalUserId !== "string" || portalUserId.trim() === "" || portalUserId.length > 100) return reject("unexpected portalUserId");
  if (!isBranchId(branchId)) return reject("unexpected branchId");
  if (previousBranchId !== null && previousBranchId !== undefined && !isBranchId(previousBranchId)) return reject("unexpected previousBranchId");
  if (!isTime(assignedAt)) return reject("unexpected assignedAt");
  return { portalUserId: portalUserId.trim(), branchId, previousBranchId: previousBranchId ?? null, assignedAt };
}

/** The Manila calendar day of an instant, "YYYY-MM-DD": the effective date of the employment change. */
export const manilaDay = (instant: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(instant));

/**
 * Applies a POS reassignment (ADR 0012). The Employee linked to the POS account (an active POS account link) is moved to the workplace that mirrors
 * the POS branch, and their Branch text takes its name, in one statement. The change is made as "POS", so the Employee change trigger writes the
 * employment-history entry ("Changed branch", effective the Manila day of the assignment) and the Employee audit row, exactly as an HR edit would.
 * Only a Cashier follows the POS; every other position stays where HR put them (ADR 0012). Nothing changes for an Employee who has left, for a branch HRMS does not have or has closed, or when the POS account is not linked.
 */
export async function applyPosStaffMove(db: AuditDatabase, move: PosStaffMove): Promise<PosStaffMoveOutcome> {
  const { rows } = await db.query<{ employee: number | null; cashier: boolean | null; status: string | null; current: number | null; workplace: number | null; open: boolean | null; moved: number | null }>(`
    WITH actor AS MATERIALIZED (SELECT set_config('hrms.actor_id', 'pos', true), set_config('hrms.actor_name', 'POS', true), set_config('hrms.effective_date', $3, true)),
    person AS (SELECT e.id, e.status, e.workplace_id, lower(btrim(e.position)) = 'cashier' AS cashier FROM public.hrms_pos_account_links l JOIN public.hrms_employees e ON e.id = l.employee_id
      WHERE l.portal_user_id = $1 AND l.unlinked_at IS NULL),
    place AS (SELECT w.id, w.name, w.is_active FROM public.hrms_workplaces w WHERE w.source = 'pos' AND w.pos_branch_id = $2),
    moved AS (
      UPDATE public.hrms_employees e SET workplace_id = place.id, branch = place.name
      FROM person, place, actor
      WHERE e.id = person.id AND person.cashier AND place.is_active AND person.status NOT IN ('Resigned', 'Terminated', 'AWOL') AND e.workplace_id IS DISTINCT FROM place.id
      RETURNING e.id
    )
    SELECT person.id AS employee, person.cashier, person.status, person.workplace_id AS current, place.id AS workplace, place.is_active AS open, (SELECT id FROM moved) AS moved
    FROM (SELECT 1) one LEFT JOIN person ON true LEFT JOIN place ON true`, [move.portalUserId, move.branchId, manilaDay(move.assignedAt)]);
  const row = rows[0];
  if (!row || row.employee === null) return "not-linked";
  if (row.moved !== null) return "moved";
  if (!row.cashier) return "not-cashier";
  if (row.workplace === null) return "unknown-workplace";
  if (!row.open) return "closed-workplace";
  if (row.status === "Resigned" || row.status === "Terminated" || row.status === "AWOL") return "not-working";
  return "unchanged";
}
