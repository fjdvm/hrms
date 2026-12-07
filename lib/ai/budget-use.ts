import type { Database } from "@/lib/database";

/** The share of the day's AI budget at which HR is told (the second notice is the budget itself). */
export const BUDGET_WARNING_PERCENT = 80;

export type AiBudgetUse = {
  /** Calls that count toward the budget on this Manila day, across every AI feature and subject. */
  used: number;
  budget: number;
  /** `warning` from 80% of the budget, `paused` once it is reached and every AI feature is refused until the next Manila day. */
  level: "warning" | "paused";
};

/**
 * How much of the shared daily budget is used on the Manila day of `now`, or null when no notice is due: no budget is set, or less
 * than 80% is used. It counts the same calls the reservation counts against `AI_DAILY_BUDGET`. Read when the Dashboard opens; nothing polls it.
 */
export async function readAiBudgetUse(db: Database, budget: number | null, now: Date): Promise<AiBudgetUse | null> {
  if (budget === null) return null;
  const { rows } = await db.query<{ used: number }>(
    `SELECT count(*)::int AS used FROM public.hrms_ai_usage WHERE counts_toward_limit AND usage_day = ($1::timestamptz AT TIME ZONE 'Asia/Manila')::date`,
    [now.toISOString()],
  );
  const { used } = rows[0];
  if (used >= budget) return { used, budget, level: "paused" };
  return used * 100 >= BUDGET_WARNING_PERCENT * budget ? { used, budget, level: "warning" } : null;
}
