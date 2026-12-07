import type { Database } from "./database";
import { EMPLOYMENT_END_SQL } from "./employment-end";
import type { FlagDetails, FlagState, FlagSummary, FormerEmployee } from "./previous-employee-terms";

type SummaryRow = Omit<FlagSummary, "canSeeDetails">;

/** The flag the profile shows: an open one first, then a confirmed one. A dismissed flag is never shown. */
export async function readFlag(db: Database, applicationId: number): Promise<SummaryRow | null> {
  const { rows } = await db.query<SummaryRow>(`SELECT f.id, f.state, f.source, f.same_mobile AS "sameMobile", e.employee_number AS "employeeNumber", e.full_name AS name,
      e.position, e.branch, e.start_date::text AS "startDate", ${EMPLOYMENT_END_SQL} AS "endDate"
    FROM public.hrms_previous_employee_flags f JOIN public.hrms_employees e ON e.id = f.employee_id
    WHERE f.application_id = $1 AND f.state <> 'dismissed' ORDER BY (f.state = 'open') DESC, f.id DESC LIMIT 1`, [applicationId]);
  return rows[0] ?? null;
}

/** Which of these Applications carry a live flag, for the list badge. Nothing but the state leaves this function. */
export async function readFlagStates(db: Database, applicationIds: number[]): Promise<Map<number, FlagState>> {
  if (!applicationIds.length) return new Map();
  const { rows } = await db.query<{ applicationId: number; state: FlagState }>(`SELECT f.application_id AS "applicationId", (ARRAY_AGG(f.state ORDER BY (f.state = 'open') DESC))[1] AS state
    FROM public.hrms_previous_employee_flags f WHERE f.application_id = ANY($1::int[]) AND f.state <> 'dismissed' GROUP BY f.application_id`, [applicationIds]);
  return new Map(rows.map((row) => [row.applicationId, row.state]));
}

/** How the match's employment ended, read only for a CONFIRMED flag. The latest resignation supplies the rehire answer; the reason is never selected. */
export async function readDetails(db: Database, applicationId: number): Promise<FlagDetails | null> {
  const { rows } = await db.query<FlagDetails>(`SELECT e.id AS "employeeId", e.position, e.branch, e.start_date::text AS "startDate", ${EMPLOYMENT_END_SQL} AS "endDate", e.status,
      r.rehire_eligible AS "rehireEligible", r.rehire_remark AS "rehireRemark"
    FROM public.hrms_previous_employee_flags f JOIN public.hrms_employees e ON e.id = f.employee_id
    LEFT JOIN LATERAL (SELECT x.rehire_eligible, x.rehire_remark FROM public.hrms_resignations x WHERE x.employee_id = e.id AND x.status IN ('Active', 'Completed') ORDER BY x.id DESC LIMIT 1) r ON true
    WHERE f.application_id = $1 AND f.state = 'confirmed' ORDER BY f.id DESC LIMIT 1`, [applicationId]);
  return rows[0] ?? null;
}

const PAST = `(e.status IN ('Resigned', 'Terminated', 'AWOL') OR EXISTS (SELECT 1 FROM public.hrms_resignations r WHERE r.employee_id = e.id AND r.status = 'Completed'))`;
/** Past employees only, by name or Employee ID. `%` and `_` in the text are literal. */
export async function searchFormerEmployees(db: Database, text: string): Promise<FormerEmployee[]> {
  const like = `%${text.replace(/[\\%_]/g, "\\$&")}%`;
  const { rows } = await db.query<FormerEmployee>(`SELECT e.id, e.employee_number AS "employeeNumber", e.full_name AS name, e.position, e.branch
    FROM public.hrms_employees e WHERE ${PAST} AND (e.full_name ILIKE $1 OR e.employee_number ILIKE $1) ORDER BY e.full_name, e.id LIMIT 10`, [like]);
  return rows;
}
export const PAST_EMPLOYEE_SQL = PAST;
