import type { Database } from "../../database";
import { RETENTION_PLACEHOLDER } from "../routine";

/** The ids of the files held for an Application in file-storage: Offer documents the Applicant uploaded, replaced Offer documents, and the account documents only this Application used. */
export async function applicationFileIds(db: Database, applicationId: string): Promise<string[]> {
  const { rows } = await db.query<{ file: string }>(`
    SELECT d.file_id AS file FROM public.hrms_offer_documents d JOIN public.hrms_offers o ON o.id = d.offer_id WHERE o.application_id = $1::int AND d.file_id IS NOT NULL
    UNION SELECT h.file_ref FROM public.hrms_document_file_history h JOIN public.hrms_offers o ON o.id = h.offer_id WHERE o.application_id = $1::int AND h.source = 'upload' AND h.file_ref IS NOT NULL
    UNION SELECT ad.file_id FROM public.applications a
      CROSS JOIN LATERAL jsonb_array_elements(a.documents_snapshot) snap
      JOIN public.applicant_documents ad ON ad.applicant_id = a.applicant_id AND ad.id = (snap->>'id')::int
      WHERE a.id = $1::int AND ad.file_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.applications other CROSS JOIN LATERAL jsonb_array_elements(other.documents_snapshot) s2
        WHERE other.id <> a.id AND other.applicant_id = a.applicant_id AND (s2->>'id')::int = ad.id AND NOT (other.profile_snapshot ? 'retiredAt'))`, [applicationId]);
  return rows.map((row) => row.file);
}

/**
 * Personal data HRMS holds about an Application outside its own row: notes, interview venue details and private notes, rejection reasons, Offer
 * details, replies and documents. Stages, dates, scores and Staff names stay. Safe to run again.
 */
export async function clearApplicationData(db: Database, applicationId: string): Promise<void> {
  const id = [applicationId];
  await db.query(`UPDATE public.hrms_application_notes SET text = $2 WHERE application_id = $1::int AND text <> $2`, [applicationId, RETENTION_PLACEHOLDER]);
  await db.query(`UPDATE public.hrms_application_interviews SET private_notes = NULL, meeting_link = NULL, map_link = NULL WHERE application_id = $1::int`, id);
  await db.query(`UPDATE public.hrms_application_activity SET reason = NULL WHERE application_id = $1::int`, id);
  await db.query(`UPDATE public.hrms_offers SET applicant_details = '{}'::jsonb, forfeit_remark = NULL WHERE application_id = $1::int`, id);
  await db.query(`UPDATE public.hrms_offer_deadline_extensions SET remark = $2 WHERE remark <> $2 AND offer_id IN (SELECT id FROM public.hrms_offers WHERE application_id = $1::int)`, [applicationId, RETENTION_PLACEHOLDER]);
  await db.query(`UPDATE public.hrms_offer_documents SET file_id = NULL, file_name = NULL, message = NULL WHERE offer_id IN (SELECT id FROM public.hrms_offers WHERE application_id = $1::int)`, id);
  await db.query(`DELETE FROM public.hrms_document_file_history WHERE offer_id IN (SELECT id FROM public.hrms_offers WHERE application_id = $1::int)`, id);
  await db.query(`DELETE FROM public.hrms_offer_emails WHERE delivered_at IS NOT NULL AND offer_id IN (SELECT id FROM public.hrms_offers WHERE application_id = $1::int)`, id);
  // The Applicant's account documents only this Application used no longer have a file.
  await db.query(`UPDATE public.applicant_documents ad SET file_id = NULL FROM public.applications a, LATERAL jsonb_array_elements(a.documents_snapshot) snap
    WHERE a.id = $1::int AND ad.applicant_id = a.applicant_id AND ad.id = (snap->>'id')::int AND NOT EXISTS (
      SELECT 1 FROM public.applications other CROSS JOIN LATERAL jsonb_array_elements(other.documents_snapshot) s2
      WHERE other.id <> a.id AND other.applicant_id = a.applicant_id AND (s2->>'id')::int = ad.id AND NOT (other.profile_snapshot ? 'retiredAt'))`, id);
}
