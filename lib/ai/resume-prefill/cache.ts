import type { Database } from "@/lib/database";
import type { Suggestions } from "./suggestions";

/** Same-file reuse: validated suggestions only, for 24 hours, then deleted. Never the résumé text. */
export const CACHE_HOURS = 24;

export async function readCached(db: Database, applicantId: string, hash: string, now: Date): Promise<Suggestions | null> {
  await db.query(`DELETE FROM public.hrms_resume_prefill_cache WHERE created_at < $1::timestamptz - make_interval(hours => $2)`, [now.toISOString(), CACHE_HOURS]);
  const { rows } = await db.query<{ suggestions: Suggestions }>(`SELECT suggestions FROM public.hrms_resume_prefill_cache WHERE applicant_id = $1 AND content_hash = $2`, [applicantId, hash]);
  // An entry cached before the summary existed has no `summary` key: it is a miss, so the résumé is read again.
  const found = rows[0]?.suggestions;
  return found && "summary" in found ? found : null;
}

export async function writeCached(db: Database, applicantId: string, hash: string, suggestions: Suggestions, now: Date): Promise<void> {
  await db.query(
    `INSERT INTO public.hrms_resume_prefill_cache (applicant_id, content_hash, suggestions, created_at) VALUES ($1, $2, $3::jsonb, $4)
     ON CONFLICT (applicant_id, content_hash) DO UPDATE SET suggestions = EXCLUDED.suggestions, created_at = EXCLUDED.created_at`,
    [applicantId, hash, JSON.stringify(suggestions), now.toISOString()],
  );
}
