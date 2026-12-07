/**
 * The date an Employee's employment ended, as a SQL expression over an `hrms_employees` row aliased `e`: the last working day of a resignation that still
 * stands, or the Manila date a Terminated or AWOL status was set. An Employee still working has none. One rule, used by the certificate of employment and
 * by the previous employee flag.
 */
export const EMPLOYMENT_END_SQL = `CASE e.status
  WHEN 'Resigned' THEN (SELECT r.last_working_day::text FROM public.hrms_resignations r WHERE r.employee_id = e.id AND r.status IN ('Active', 'Completed') ORDER BY r.id DESC LIMIT 1)
  WHEN 'Terminated' THEN (SELECT (u.occurred_at AT TIME ZONE 'Asia/Manila')::date::text FROM public.hrms_employee_audit u WHERE u.employee_id = e.id AND u.kind = 'status' ORDER BY u.id DESC LIMIT 1)
  WHEN 'AWOL' THEN (SELECT (u.occurred_at AT TIME ZONE 'Asia/Manila')::date::text FROM public.hrms_employee_audit u WHERE u.employee_id = e.id AND u.kind = 'status' ORDER BY u.id DESC LIMIT 1)
END`;
