import type { Database } from "./database";

/** One Employee record on the other end of a rehire link. */
export type RehireRecord = { id: number; employeeNumber: string; position: string; startDate: string };
/** `previous` is the record this one was rehired from; `rehired` are the newer records made from this one. Both are derived, so the old record is never written. */
export type RehireLinks = { previous: RehireRecord | null; rehired: RehireRecord[] };

const PICK = `e.id, e.employee_number AS "employeeNumber", e.position, e.start_date::text AS "startDate"`;

export async function readRehireLinks(db: Database, employeeId: number): Promise<RehireLinks> {
  const [previous, rehired] = await Promise.all([
    db.query<RehireRecord>(`SELECT ${PICK} FROM public.hrms_employees me JOIN public.hrms_employees e ON e.id = me.previous_employee_id WHERE me.id = $1`, [employeeId]),
    db.query<RehireRecord>(`SELECT ${PICK} FROM public.hrms_employees e WHERE e.previous_employee_id = $1 ORDER BY e.id`, [employeeId]),
  ]);
  return { previous: previous.rows[0] ?? null, rehired: rehired.rows };
}
