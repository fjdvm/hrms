import type { Database } from "../database";
import { TOUR_VERSION } from "./steps";

export type TourOutcome = "completed" | "skipped";

/** The tour versions this Staff member has already finished or skipped. */
export async function seenVersions(db: Database, staffId: string): Promise<number[]> {
  const { rows } = await db.query<{ version: number }>(`SELECT version FROM public.hrms_tour_seen WHERE staff_id = $1 ORDER BY version`, [staffId]);
  return rows.map((row) => row.version);
}

/**
 * Records the current version once. A second call (a double click, a second tab) changes nothing. Returns whether this call recorded it.
 * A replay passes `again`: it records the version again, with the new outcome and time, instead of leaving the first row as it was.
 */
export async function recordSeen(db: Database, staffId: string, outcome: TourOutcome, version = TOUR_VERSION, again = false): Promise<boolean> {
  if (again) {
    await db.query(
      `INSERT INTO public.hrms_tour_seen (staff_id, version, outcome) VALUES ($1, $2, $3)
       ON CONFLICT (staff_id, version) DO UPDATE SET outcome = EXCLUDED.outcome, seen_at = clock_timestamp()`,
      [staffId, version, outcome]);
    return true;
  }
  const { rows } = await db.query<{ version: number }>(
    `INSERT INTO public.hrms_tour_seen (staff_id, version, outcome) VALUES ($1, $2, $3) ON CONFLICT (staff_id, version) DO NOTHING RETURNING version`,
    [staffId, version, outcome]);
  return rows.length === 1;
}
