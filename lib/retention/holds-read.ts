import type { Database } from "../database";
import { ENDING_SOON_DAYS } from "./holds-terms";

/** Active holds whose end date falls within the next 14 days (today included), by kind of record. For Needs attention; the Module gate is applied there. */
export async function countHoldsEnding(db: Database, today: string): Promise<{ employee: number; applicant: number }> {
  const { rows } = await db.query<{ kind: "employee" | "applicant"; count: number }>(`SELECT subject_kind AS kind, count(*)::int AS count FROM public.hrms_retention_holds
    WHERE lifted_at IS NULL AND ends_on >= $1::date AND ends_on <= $1::date + $2::int GROUP BY subject_kind`, [today, ENDING_SOON_DAYS]);
  const count = (kind: string) => rows.find((row) => row.kind === kind)?.count ?? 0;
  return { employee: count("employee"), applicant: count("applicant") };
}
