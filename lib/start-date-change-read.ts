import type { Database } from "./database";
import type { StartDateHistoryEntry } from "./start-date-change";

type ChangeRow = {
  id: string; startDate: string; previousStartDate: string; probationEnd: string | null; remark: string;
  proofFileName: string | null; actorName: string; occurredAt: string;
};

/**
 * The Start date history of one Employee, newest first: every change with its old and new date, remark, proof, who and when, then the
 * original start date from the accepted Offer (acted by "System"). The newest entry is the current start date. A proof opens through
 * `/api/employees/<id>/start-date/<change>/proof`, which makes a fresh storage link on each view.
 */
export async function readStartDateHistory(db: Database, employeeId: number): Promise<StartDateHistoryEntry[]> {
  const { rows: changes } = await db.query<ChangeRow>(`SELECT c.id::text, c.new_start_date::text AS "startDate", c.previous_start_date::text AS "previousStartDate",
      c.new_probation_end::text AS "probationEnd", c.remark, c.proof_file_name AS "proofFileName", c.actor_name AS "actorName", c.occurred_at::text AS "occurredAt"
    FROM public.hrms_employee_start_date_changes c WHERE c.employee_id = $1 ORDER BY c.id DESC`, [employeeId]);
  const { rows: base } = await db.query<{ startDate: string; probationEnd: string | null; acceptedAt: string }>(`SELECT e.start_date::text AS "startDate",
      e.probation_end_date::text AS "probationEnd", COALESCE(o.replied_at, o.created_at)::text AS "acceptedAt"
    FROM public.hrms_employees e JOIN public.hrms_offers o ON o.id = e.offer_id WHERE e.id = $1`, [employeeId]);
  if (!base[0]) return [];
  const oldest = changes[changes.length - 1];
  const entries: StartDateHistoryEntry[] = changes.map((change, index) => ({
    id: change.id, startDate: change.startDate, previousStartDate: change.previousStartDate, probationEnd: change.probationEnd, remark: change.remark,
    proofFileName: change.proofFileName, proofUrl: change.proofFileName ? `/api/employees/${employeeId}/start-date/${change.id}/proof` : null,
    actorName: change.actorName, occurredAt: change.occurredAt, current: index === 0, original: false,
  }));
  entries.push({
    id: "original", startDate: oldest ? oldest.previousStartDate : base[0].startDate, previousStartDate: null, probationEnd: oldest ? null : base[0].probationEnd,
    remark: "", proofFileName: null, proofUrl: null, actorName: "System", occurredAt: base[0].acceptedAt, current: changes.length === 0, original: true,
  });
  return entries;
}
