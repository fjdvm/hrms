import type { Database } from "./database";
import { OfferError } from "./offers";
import { scheduleSummary } from "./work-schedule";
import type { OfferTerms } from "./offer-terms";

/**
 * What the Draft's terms write to `hrms_offers`, in the column order of both statements below: salary, start date, employment type,
 * the Work schedule summary text (so the offer email, the Offer page and the hire copy keep working), probation, reports-to, and the structured
 * days, start and end.
 */
const termValues = (terms: OfferTerms) => [
  terms.monthlySalary, terms.startDate, terms.employmentType, scheduleSummary(terms.workSchedule), terms.probation, terms.reportsTo.trim(),
  terms.workSchedule.days, terms.workSchedule.start, terms.workSchedule.end,
];

/** Inserts a Draft for an Application at the Offer Stage that has no Offer; its branch comes from the Job Posting. The new id, or conflict / not-found. */
export async function insertDraft(db: Database, applicationId: number, terms: OfferTerms, createdBy: string): Promise<number> {
  try {
    const { rows } = await db.query<{ id: number | null; known: boolean }>(`
      WITH inserted AS (
        INSERT INTO public.hrms_offers
          (application_id, monthly_salary, start_date, employment_type, schedule, probation, reports_to, work_days, shift_start, shift_end, branch, workplace_id, created_by_name)
        SELECT a.id, $2, $3::date, $4, $5, $6, $7, $8::smallint[], $9::time, $10::time, a.location,
          (SELECT j.workplace_id FROM public.job_postings j WHERE j.id = a.job_posting_id), $11
        FROM public.hrms_all_applications a
        WHERE a.id = $1 AND a.stage = 'Offer'
          AND NOT EXISTS (SELECT 1 FROM public.hrms_offers o WHERE o.application_id = a.id)
        RETURNING id
      )
      SELECT (SELECT id FROM inserted) AS id,
        EXISTS (SELECT 1 FROM public.hrms_all_applications WHERE id = $1) AS known`,
    [applicationId, ...termValues(terms), createdBy]);
    if (rows[0].id !== null) return rows[0].id;
    throw new OfferError(rows[0].known ? "conflict" : "not-found");
  } catch (error) {
    if ((error as { code?: string }).code === "23505") throw new OfferError("conflict");
    throw error;
  }
}

/** Edits a Draft. Once sent the terms are locked, and a Withdrawn Application's Offer allows no action. */
export async function updateDraft(db: Database, id: number, terms: OfferTerms): Promise<void> {
  const { rows } = await db.query<{ updated: boolean; known: boolean }>(`
    WITH updated AS (
      UPDATE public.hrms_offers o SET monthly_salary = $2, start_date = $3::date, employment_type = $4,
        schedule = $5, probation = $6, reports_to = $7, work_days = $8::smallint[], shift_start = $9::time, shift_end = $10::time,
        updated_at = clock_timestamp()
      FROM public.hrms_all_applications a
      WHERE o.id = $1 AND o.status = 'Draft' AND a.id = o.application_id AND a.stage <> 'Withdrawn'
      RETURNING o.id
    )
    SELECT EXISTS (SELECT 1 FROM updated) AS updated,
      EXISTS (SELECT 1 FROM public.hrms_offers WHERE id = $1) AS known`, [id, ...termValues(terms)]);
  if (!rows[0].updated) throw new OfferError(rows[0].known ? "conflict" : "not-found");
}
