import { auditStep, deliverAuditEvents, type AuditDatabase } from "../audit";
import type { Staff } from "../portal/client";
import type { UsableRow } from "../performance-attendance-rows";
import type { LinkChoice } from "./analyse";

/** The Module name audit-logs lists for attendance events on HRMS. */
export const AUDIT_MODULE = "Attendance Biometrics";
const actorOf = (staff: Pick<Staff, "id" | "username" | "name">) => ({ id: staff.id ?? staff.username, username: staff.username, name: staff.name });

export class LinkRefused extends Error {
  constructor(public readonly reason: "taken" | "not-available") { super(`Biometric link: ${reason}`); }
}

/**
 * Saves the confirmed links in one statement: each Employee gets the device number only while they still have none, so a number in use, or an
 * Employee who already has one, changes nothing and the whole set is refused. One Audit event with the count, never a number or a name.
 */
export async function saveLinks(db: AuditDatabase, staff: Pick<Staff, "id" | "username" | "name">, links: readonly LinkChoice[]): Promise<void> {
  if (links.length === 0) return;
  const built = auditStep({
    module: AUDIT_MODULE, action: "biometric_id.linked", staff: actorOf(staff), description: `${staff.name} linked Biometric IDs.`,
    target: { type: "biometric_link", id: "batch", display_name: "Biometric ID links" },
  }, 6, "(SELECT n FROM counted WHERE n = $5::int) src", `jsonb_build_object('metadata', jsonb_build_object('linked_count', src.n))`);
  let rows: { id: number }[];
  try {
    ({ rows } = await db.query<{ id: number }>(`
      WITH actor AS MATERIALIZED (SELECT set_config('hrms.actor_id', $1, true), set_config('hrms.actor_name', $2, true)),
      linked AS (
        UPDATE public.hrms_employees e SET biometric_id = l.biometric_id
        FROM unnest($3::int[], $4::text[]) AS l(employee_id, biometric_id), actor
        WHERE e.id = l.employee_id AND e.biometric_id IS NULL RETURNING e.id
      ), counted AS (SELECT count(*)::int AS n FROM linked), queued AS (
        ${built.sql}
      ) SELECT id FROM linked`, [actorOf(staff).id, staff.name, links.map((l) => l.employeeId), links.map((l) => l.deviceId), links.length, ...built.values]));
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "23505") throw new LinkRefused("taken");
    throw error;
  }
  if (rows.length !== links.length) throw new LinkRefused("not-available");
  await deliverAuditEvents(db, built.id);
}

export type SavedImport = { importId: number; usable: number; rejected: number; replaced: number };

/**
 * Saves the usable rows through the same tables Performance reads: one import record, then each row replacing any earlier row for the same
 * Employee and date. One statement, so rows, record, local history and the Audit event commit together. The event has counts only.
 */
export async function saveRows(db: AuditDatabase, staff: Pick<Staff, "id" | "username" | "name">, input: { fileName: string; sourceRef: string; total: number; rejected: number; rows: readonly UsableRow[] }): Promise<SavedImport> {
  const actor = actorOf(staff);
  const built = auditStep({
    module: AUDIT_MODULE, action: "attendance_file.imported", staff: actor, description: `${staff.name} imported an attendance file.`,
    target: { type: "attendance_import", id: "new", display_name: "Attendance import" },
  }, 12, "imported i",
  `jsonb_build_object('target', jsonb_build_object('type', 'attendance_import', 'id', i.id::text, 'display_name', 'Attendance import'),
    'metadata', jsonb_build_object('usable_count', i.usable_rows, 'rejected_count', i.rejected_rows, 'replaced_count', (SELECT n FROM replaced)))`);
  const { rows } = await db.query<SavedImport>(`
    WITH replaced AS (
      SELECT count(*)::int AS n FROM unnest($8::int[], $9::date[]) AS t(employee_id, date)
      JOIN public.hrms_performance_attendance a ON a.employee_id = t.employee_id AND a.date = t.date
    ), imported AS (
      INSERT INTO public.hrms_performance_imports (file_name, source_ref, total_rows, usable_rows, rejected_rows, imported_by_id, imported_by_name)
      VALUES ($1, $2, $3::int, $4::int, $5::int, $6, $7) RETURNING *
    ), saved AS (
      INSERT INTO public.hrms_performance_attendance (employee_id, date, time_in, time_out, import_id)
      SELECT r.employee_id, r.date, r.time_in::time, r.time_out::time, imported.id
      FROM unnest($8::int[], $9::date[], $10::text[], $11::text[]) AS r(employee_id, date, time_in, time_out) CROSS JOIN imported
      ON CONFLICT (employee_id, date) DO UPDATE SET time_in = EXCLUDED.time_in, time_out = EXCLUDED.time_out, import_id = EXCLUDED.import_id
      RETURNING 1
    ), logged AS (
      INSERT INTO public.hrms_performance_audit (actor_id, actor_name, action, subject, subject_id, detail)
      SELECT $6, $7, 'attendance-imported', 'import', id::text, jsonb_build_object('usableRows', usable_rows, 'rejectedRows', rejected_rows) FROM imported
    ), queued AS (${built.sql})
    SELECT id AS "importId", usable_rows AS usable, rejected_rows AS rejected, (SELECT n FROM replaced) AS replaced FROM imported`,
  [input.fileName, input.sourceRef, input.total, input.rows.length, input.rejected, actor.id, staff.name,
    input.rows.map((r) => r.employeeId), input.rows.map((r) => r.date), input.rows.map((r) => r.timeIn), input.rows.map((r) => r.timeOut),
    ...built.values]);
  await deliverAuditEvents(db, built.id);
  return rows[0];
}
