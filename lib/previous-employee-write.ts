import type { Database } from "./database";
import { auditStep, deliverAuditEvents } from "./audit";
import { PAST_EMPLOYEE_SQL } from "./previous-employee-read";
import type { Staff } from "./portal/client";

type Actor = Pick<Staff, "id" | "username" | "name">;
const target = (applicationId: number) => ({ type: "application", id: String(applicationId), display_name: `Application ${applicationId}` });

/** Decides an open flag in one statement: the state change and its Audit event (ids only) together. False when the flag is not open for this Application. */
async function decide(db: Database, staff: Actor, applicationId: number, flagId: number, state: "confirmed" | "dismissed"): Promise<boolean> {
  const values: unknown[] = [flagId, applicationId, state, staff.id ?? staff.username, staff.name];
  const action = state === "confirmed" ? "previous_employee_flag.confirmed" : "previous_employee_flag.dismissed";
  const audit = auditStep({ module: "Employee Information", action, staff, target: target(applicationId),
    description: `${staff.name} ${state === "confirmed" ? "confirmed" : "dismissed"} a possible previous employee.` }, values.length + 1,
  `(SELECT d.id AS flag_id, d.application_id, d.employee_id FROM decided d) src`,
  `jsonb_build_object('metadata', jsonb_build_object('application_id', src.application_id, 'employee_id', src.employee_id, 'flag_id', src.flag_id))`);
  values.push(...audit.values);
  const { rows } = await db.query<{ done: boolean }>(`
    WITH decided AS (
      UPDATE public.hrms_previous_employee_flags SET state = $3::text, decided_by_id = $4::text, decided_by_name = $5::text, decided_at = clock_timestamp()
      WHERE id = $1 AND application_id = $2 AND state = 'open' RETURNING id, application_id, employee_id
    ), audited AS (${audit.sql})
    SELECT EXISTS (SELECT 1 FROM decided) AS done`, values);
  if (!rows[0].done) return false;
  await deliverAuditEvents(db, audit.id);
  return true;
}
export const confirmFlag = (db: Database, staff: Actor, applicationId: number, flagId: number) => decide(db, staff, applicationId, flagId, "confirmed");
/** Permanent for that Application: nothing raises this flag again. */
export const dismissFlag = (db: Database, staff: Actor, applicationId: number, flagId: number) => decide(db, staff, applicationId, flagId, "dismissed");

/**
 * HR links a former employee the name check missed: the same open flag, to be confirmed or dismissed like any other. A dismissed pair is reopened by this
 * deliberate act; an open or confirmed one is left alone. Returns the flag id, or null when the Application is unknown, the person is not a past employee,
 * or the pair is already flagged.
 */
export async function linkFormerEmployee(db: Database, staff: Actor, applicationId: number, employeeId: number): Promise<number | null> {
  const values: unknown[] = [applicationId, employeeId, staff.id ?? staff.username, staff.name];
  const audit = auditStep({ module: "Employee Information", action: "previous_employee_flag.linked_manually", staff, target: target(applicationId),
    description: `${staff.name} linked a former employee to an Application.` }, values.length + 1,
  `(SELECT l.id AS flag_id, l.application_id, l.employee_id FROM linked l) src`,
  `jsonb_build_object('metadata', jsonb_build_object('application_id', src.application_id, 'employee_id', src.employee_id, 'flag_id', src.flag_id))`);
  values.push(...audit.values);
  const { rows } = await db.query<{ id: number | null }>(`
    WITH linked AS (
      INSERT INTO public.hrms_previous_employee_flags (application_id, employee_id, source, matched_on, same_mobile, raised_by_id, raised_by_name)
      SELECT a.id, e.id, 'manual', ARRAY['manual'], false, $3::text, $4::text
      FROM public.hrms_all_applications a, public.hrms_employees e WHERE a.id = $1 AND e.id = $2 AND ${PAST_EMPLOYEE_SQL} AND e.application_id <> a.id
      ON CONFLICT (application_id, employee_id) DO UPDATE SET state = 'open', source = 'manual', matched_on = ARRAY['manual'], same_mobile = false,
        raised_by_id = EXCLUDED.raised_by_id, raised_by_name = EXCLUDED.raised_by_name, raised_at = clock_timestamp(), decided_by_id = NULL, decided_by_name = NULL, decided_at = NULL
        WHERE public.hrms_previous_employee_flags.state = 'dismissed'
      RETURNING id, application_id, employee_id
    ), audited AS (${audit.sql})
    SELECT (SELECT id FROM linked) AS id`, values);
  if (rows[0].id === null) return null;
  await deliverAuditEvents(db, audit.id);
  return rows[0].id;
}
