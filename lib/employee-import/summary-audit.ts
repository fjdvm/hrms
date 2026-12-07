import { auditStep, deliverAuditEvents, type AuditDatabase } from "../audit";
import type { Staff } from "../portal/client";

/** The Module name audit-logs lists for Employee events on HRMS. */
export const AUDIT_MODULE = "Employee Information";
export type ImportCounts = { ready: number; created: number; rejected: number };

/**
 * The one summary Audit Event of an import (Action "employees.imported", added to the audit-logs catalog first): who ran it and three counts.
 * Never a name, employee number, contact detail, Biometric ID or file name. Queued in the outbox and sent in the background; the same
 * idempotency key is used on every retry.
 */
export async function recordImportSummary(db: AuditDatabase, staff: Pick<Staff, "id" | "username" | "name">, counts: ImportCounts): Promise<void> {
  const built = auditStep({
    module: AUDIT_MODULE, action: "employees.imported", staff: { id: staff.id ?? staff.username, username: staff.username, name: staff.name },
    description: `${staff.name} imported employees.`, target: { type: "employee_import", id: "batch", display_name: "Employee import" },
  }, 1, "(SELECT 1) src",
  "jsonb_build_object('metadata', jsonb_build_object('ready_count', $3::int, 'created_count', $4::int, 'rejected_count', $5::int))");
  await db.query(built.sql, [...built.values, counts.ready, counts.created, counts.rejected]);
  await deliverAuditEvents(db, built.id);
}
