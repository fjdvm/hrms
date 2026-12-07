import type { Database } from "./database";

/** An access cut-off or withdrawal the Portal has not confirmed. `kind` is what HRMS asked for; `error` is a short code, never a message with details. */
export type PendingCutOff = { kind: "cut" | "withdraw"; attempts: number; error: string | null; nextAttemptAt: string };

export async function readPendingCutOff(db: Database, employeeId: number): Promise<PendingCutOff | null> {
  const { rows } = await db.query<PendingCutOff>(`SELECT action AS kind, attempts, last_error AS error, next_attempt_at::text AS "nextAttemptAt"
    FROM public.hrms_access_cutoffs WHERE employee_id = $1 AND confirmed_at IS NULL`, [employeeId]);
  return rows[0] ?? null;
}

/** Employees whose cut-off the Portal has not confirmed: the Needs attention count. */
export async function countPendingCutOffs(db: Database): Promise<number> {
  const { rows } = await db.query<{ count: number }>(`SELECT count(*)::int AS count FROM public.hrms_access_cutoffs WHERE confirmed_at IS NULL`);
  return rows[0].count;
}
