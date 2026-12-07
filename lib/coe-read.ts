import type { Database } from "./database";
import type { CoeSnapshot } from "./coe-terms";

export type CoeSummary = {
  id: number; withCompensation: boolean; issuedAt: string; issuedByName: string; snapshot: Omit<CoeSnapshot, "monthlyPay"> & { monthlyPay?: number };
  links: number; /** ISO UTC timestamps. */ lastSentAt: string; lastExpiresAt: string;
};

/**
 * The Employee's certificates, newest first, with how many links went out and when the latest one expires. The pay in a snapshot is returned only
 * when `canSeePay` is true, so no screen can show it by mistake. The file is never linked from here: the secure link is the only way out.
 */
export async function readCoes(db: Database, employeeId: number, canSeePay: boolean): Promise<CoeSummary[]> {
  const { rows } = await db.query<CoeSummary>(`SELECT c.id, c.with_compensation AS "withCompensation", to_char(c.issued_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS "issuedAt", c.issued_by_name AS "issuedByName",
      c.snapshot, (SELECT count(*)::int FROM public.hrms_coe_links l WHERE l.coe_id = c.id) AS links,
      (SELECT to_char(max(l.created_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM public.hrms_coe_links l WHERE l.coe_id = c.id) AS "lastSentAt",
      (SELECT to_char(max(l.expires_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM public.hrms_coe_links l WHERE l.coe_id = c.id) AS "lastExpiresAt"
    FROM public.hrms_coe c WHERE c.employee_id = $1 ORDER BY c.id DESC`, [employeeId]);
  return rows.map((row) => {
    const { monthlyPay, ...rest } = row.snapshot;
    return { ...row, snapshot: canSeePay && monthlyPay !== null ? { ...rest, monthlyPay } : rest };
  });
}
