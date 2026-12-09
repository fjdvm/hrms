import type { Database } from "./database";

/** The most Interviews an Interviewer can have on one calendar day (Manila time). The Interviewer dropdown greys out anyone who has this many, and the server refuses a fourth. */
export const MAX_INTERVIEWS_PER_DAY = 3;

/**
 * How many Interviews each Interviewer has on a Manila day: booked, not yet given a result, on an Application still at the Interview Stage.
 * `exceptInterviewId` leaves out the Interview being rescheduled, so moving it within its own day never counts against itself.
 */
export async function interviewsOnDay(db: Pick<Database, "query">, date: string, exceptInterviewId?: number): Promise<Record<string, number>> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return {};
  const { rows } = await db.query<{ id: string; n: number }>(
    `SELECT i.interviewer_id AS id, count(*)::int AS n
       FROM public.hrms_application_interviews i JOIN public.hrms_all_applications a ON a.id = i.application_id
      WHERE i.interviewer_id IS NOT NULL AND i.result IS NULL AND a.stage = 'Interview'
        AND (i.starts_at AT TIME ZONE 'Asia/Manila')::date = $1::date AND ($2::bigint IS NULL OR i.id <> $2)
      GROUP BY i.interviewer_id`, [date, exceptInterviewId ?? null]);
  return Object.fromEntries(rows.map((row) => [row.id, row.n]));
}

export const isFullDay = (counts: Record<string, number>, interviewerId: string) => (counts[interviewerId] ?? 0) >= MAX_INTERVIEWS_PER_DAY;
