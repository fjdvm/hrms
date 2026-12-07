import type { Database } from "./database";

/** Whether the applicant's birthday agrees with the former employee's. Information only: it never blocks an Offer. */
export type BirthdayCheck = "match" | "differs";

/**
 * Compares the birthday the applicant gave for their Offer with the former employee's, for open or manually linked flags only (a dismissed flag, or a
 * name match HR already confirmed, is not checked). Any one match is a match. Nothing is returned when either birthday is missing, or when there is no
 * such flag, so the answer is always "match", "differs" or nothing. The dates themselves never leave this function.
 */
export async function readBirthdayCheck(db: Database, applicationId: number): Promise<BirthdayCheck | null> {
  const { rows } = await db.query<{ verdict: BirthdayCheck | null }>(`SELECT CASE WHEN bool_or(a.birthday = e.birthday) THEN 'match' WHEN count(*) > 0 THEN 'differs' END AS verdict
    FROM public.hrms_previous_employee_flags f
    JOIN public.hrms_employees e ON e.id = f.employee_id
    JOIN public.hrms_offers o ON o.application_id = f.application_id,
    LATERAL (SELECT NULLIF(o.applicant_details->>'birthday', '')::date AS birthday) a
    WHERE f.application_id = $1 AND f.state <> 'dismissed' AND (f.state = 'open' OR f.source = 'manual')
      AND e.birthday IS NOT NULL AND a.birthday IS NOT NULL`, [applicationId]);
  return rows[0]?.verdict ?? null;
}
