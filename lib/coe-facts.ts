import type { Database } from "./database";
import type { CoeFacts } from "./coe-terms";

/**
 * What a certificate states about one Employee, read fresh at issue time. The end date is the last working day of a resignation that still stands,
 * or the Manila date a Terminated or AWOL status was set; an Employee still working has none. The email is the personal one on the application.
 */
export async function readCoeFacts(db: Database, employeeId: number): Promise<CoeFacts | undefined> {
  const { rows } = await db.query<CoeFacts>(`SELECT e.status, COALESCE(a.applicant_name, e.full_name) AS name, e.position, e.start_date::text AS "startDate",
      CASE e.status
        WHEN 'Resigned' THEN (SELECT r.last_working_day::text FROM public.hrms_resignations r WHERE r.employee_id = e.id AND r.status IN ('Active', 'Completed') ORDER BY r.id DESC LIMIT 1)
        WHEN 'Terminated' THEN (SELECT (u.occurred_at AT TIME ZONE 'Asia/Manila')::date::text FROM public.hrms_employee_audit u WHERE u.employee_id = e.id AND u.kind = 'status' ORDER BY u.id DESC LIMIT 1)
        WHEN 'AWOL' THEN (SELECT (u.occurred_at AT TIME ZONE 'Asia/Manila')::date::text FROM public.hrms_employee_audit u WHERE u.employee_id = e.id AND u.kind = 'status' ORDER BY u.id DESC LIMIT 1)
      END AS "endDate",
      e.monthly_salary AS "monthlyPay", a.applicant_email AS email,
      EXISTS (SELECT 1 FROM public.hrms_resignations r WHERE r.employee_id = e.id AND r.status IN ('Active', 'Completed') AND r.letter_file_id IS NOT NULL) AS "hasLetter"
    FROM public.hrms_employees e LEFT JOIN public.hrms_all_applications a ON a.id = e.application_id WHERE e.id = $1`, [employeeId]);
  return rows[0];
}
