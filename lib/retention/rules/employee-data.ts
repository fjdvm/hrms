import type { Database } from "../../database";
import { RETENTION_PLACEHOLDER } from "../routine";
import { applicationFileIds, clearApplicationData } from "./application-data";
import { retireApplicationRow } from "./applications";

/** Every file held for an Employee in file-storage: the 201 documents, upload records, resignation letters and proofs, start-date proofs, certificates, and the hiring Application's own files. */
export async function employeeFileIds(db: Database, employeeId: string): Promise<string[]> {
  const { rows } = await db.query<{ file: string }>(`
    SELECT d.file_id AS file FROM public.hrms_employee_documents d WHERE d.employee_id = $1::int AND d.source = 'upload' AND d.file_id IS NOT NULL
    UNION SELECT ad.file_id FROM public.hrms_employee_documents d JOIN public.applicant_documents ad ON ad.id = d.file_id::int
      WHERE d.employee_id = $1::int AND d.source = 'application' AND d.file_id ~ '^[0-9]+$' AND ad.file_id IS NOT NULL
    UNION SELECT file_id FROM public.hrms_employee_document_uploads WHERE employee_id = $1::int
    UNION SELECT file_id FROM public.hrms_resignation_files WHERE employee_id = $1::int
    UNION SELECT letter_file_id FROM public.hrms_resignations WHERE employee_id = $1::int AND letter_file_id IS NOT NULL
    UNION SELECT cancel_proof_file_id FROM public.hrms_resignations WHERE employee_id = $1::int AND cancel_proof_file_id IS NOT NULL
    UNION SELECT proof_file_id FROM public.hrms_employee_start_date_changes WHERE employee_id = $1::int AND proof_file_id IS NOT NULL
    UNION SELECT file_id FROM public.hrms_coe WHERE employee_id = $1::int AND file_id IS NOT NULL`, [employeeId]);
  const { rows: hired } = await db.query<{ application: string }>(`SELECT application_id::text AS application FROM public.hrms_employees WHERE id = $1::int`, [employeeId]);
  const own = rows.map((row) => row.file);
  const fromApplication = hired[0] ? await applicationFileIds(db, hired[0].application) : [];
  return [...new Set([...own, ...fromApplication])];
}

/**
 * Personal data HRMS holds about an Employee outside the record: Government IDs, the emergency contact, document and upload records, the reason for
 * leaving and every remark, certificate contents and links, what the history recorded, and the hiring Application. The rehire answer and the dates
 * stay as the minimal rehire record. Safe to run again.
 */
export async function clearEmployeeData(db: Database, employeeId: string): Promise<void> {
  const id = [employeeId];
  await db.query(`DELETE FROM public.hrms_employee_government_ids WHERE employee_id = $1::int`, id);
  await db.query(`DELETE FROM public.hrms_employee_emergency_contacts WHERE employee_id = $1::int`, id);
  await db.query(`DELETE FROM public.hrms_employee_document_uploads WHERE employee_id = $1::int`, id);
  await db.query(`UPDATE public.hrms_employee_documents SET file_id = NULL, file_name = NULL WHERE employee_id = $1::int`, id);
  await db.query(`DELETE FROM public.hrms_resignation_files WHERE employee_id = $1::int`, id);
  // The letter and reason columns are required, so they read "[removed]"; a cancelled resignation must keep a remark.
  await db.query(`UPDATE public.hrms_resignations SET reason = $2, letter_file_id = $2, letter_file_name = $2, rehire_remark = NULL,
    cancel_remark = CASE WHEN status = 'Cancelled' THEN $2 ELSE NULL END, cancel_proof_file_id = NULL, cancel_proof_file_name = NULL WHERE employee_id = $1::int`, [employeeId, RETENTION_PLACEHOLDER]);
  await db.query(`UPDATE public.hrms_employee_start_date_changes SET remark = $2, proof_file_id = NULL, proof_file_name = NULL WHERE employee_id = $1::int`, [employeeId, RETENTION_PLACEHOLDER]);
  await db.query(`DELETE FROM public.hrms_coe_links WHERE coe_id IN (SELECT id FROM public.hrms_coe WHERE employee_id = $1::int)`, id);
  await db.query(`UPDATE public.hrms_coe SET file_id = NULL, snapshot = '{}'::jsonb WHERE employee_id = $1::int`, id);
  // The scanner number is personal data too; clearing it also frees it for another Employee.
  await db.query(`UPDATE public.hrms_employees SET biometric_id = NULL WHERE id = $1::int`, id);
  await db.query(`UPDATE public.hrms_employee_history SET old_value = NULL, new_value = NULL WHERE employee_id = $1::int`, id);
  await db.query(`UPDATE public.hrms_employee_audit SET old_value = NULL, new_value = NULL WHERE employee_id = $1::int`, id);
  const { rows } = await db.query<{ application: string }>(`SELECT application_id::text AS application FROM public.hrms_employees WHERE id = $1::int`, id);
  if (rows[0]) {
    await clearApplicationData(db, rows[0].application);
    await retireApplicationRow(db, rows[0].application);
  }
}
