import type { Database } from "./database";
import type { ResignationSummary } from "./resignation-terms";

type Row = {
  id: string; status: ResignationSummary["status"]; receivedOn: string; lastWorkingDay: string; lastDayChanges: number; letterFileName: string;
  emailEmployee: boolean; accessCutoff: ResignationSummary["accessCutoff"]; recordedByName: string; recordedAt: string;
  cancelRemark: string | null; cancelProofFileName: string | null; cancelledByName: string | null; cancelledAt: string | null;
  reason: string; rehireEligible: boolean; rehireRemark: string | null;
};

/**
 * Every resignation of one Employee, newest first (the active one, then cancelled and completed ones as history). The reason for leaving and the
 * rehire answer are added only when `sensitive` is true, which the module sets from the HR-sensitive permission: for anyone else they are never
 * put on the object, so no screen can show them by mistake. Files open through `/api/employees/<id>/resignation/<resignation>/<letter|proof>`.
 */
export async function readResignations(db: Database, employeeId: number, sensitive: boolean): Promise<ResignationSummary[]> {
  const { rows } = await db.query<Row>(`SELECT r.id::text, r.status, r.received_on::text AS "receivedOn", r.last_working_day::text AS "lastWorkingDay",
      r.last_day_changes AS "lastDayChanges", r.letter_file_name AS "letterFileName", r.email_employee AS "emailEmployee", r.access_cutoff AS "accessCutoff",
      r.recorded_by_name AS "recordedByName", r.recorded_at::text AS "recordedAt", r.cancel_remark AS "cancelRemark",
      r.cancel_proof_file_name AS "cancelProofFileName", r.cancelled_by_name AS "cancelledByName", r.cancelled_at::text AS "cancelledAt",
      r.reason, r.rehire_eligible AS "rehireEligible", r.rehire_remark AS "rehireRemark"
    FROM public.hrms_resignations r WHERE r.employee_id = $1 ORDER BY r.id DESC`, [employeeId]);
  return rows.map(({ reason, rehireEligible, rehireRemark, ...row }) => ({
    ...row,
    letterUrl: `/api/employees/${employeeId}/resignation/${row.id}/letter`,
    cancelProofUrl: row.cancelProofFileName ? `/api/employees/${employeeId}/resignation/${row.id}/proof` : null,
    ...(sensitive ? { reason, rehireEligible, rehireRemark } : {}),
  }));
}
