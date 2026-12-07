import { database, type Database } from "./database";
import { buildAuditEvent, deliverAuditEvents } from "./audit";
import { manilaDate } from "./employee-activation";
import { gatewayMaterialFiles } from "./training-material-files";
import { retentionConfig, type RetentionConfig } from "./retention/config";
import { holdLookup, retentionHoldsFor } from "./retention/holds";
import { retryPendingCareersErasures } from "./retention/erase";
import { RETENTION_RULES } from "./retention/rules";
import { runAllRetention, type DeleteFile, type RetentionRule } from "./retention/routine";

/** file-storage's existing Delete through the gateway. A File that is already deleted counts as deleted; any other failure leaves the record for the next run. */
export const gatewayDeleteFile: DeleteFile = async (fileId) => {
  try { await gatewayMaterialFiles().remove(fileId); return true; } catch { return false; }
};

/**
 * `GET /api/cron/retention`, daily (`.github/workflows/retention.yml`): ends holds past their end date, then runs every retention rule and records one
 * Audit Event per data type with counts only. In report-only mode the counts show what would change and nothing does.
 */
export function retentionJob(db: Database = database, now: () => Date = () => new Date(), deleteFile: DeleteFile = gatewayDeleteFile,
  rules: readonly RetentionRule[] = RETENTION_RULES, config: () => RetentionConfig = retentionConfig) {
  return async (request: Request): Promise<Response> => {
    const secret = process.env.CRON_SECRET;
    if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return Response.json({ error: "Unauthorized" }, { status: 401 });
    try {
      const expired = await retentionHoldsFor(undefined, db, now).expireDue();
      const careersRemoved = await retryPendingCareersErasures(db).catch(() => 0);
      const settings = config();
      const context = { db, config: settings, now, deleteFile, isHeld: holdLookup(db, manilaDate(now())) };
      const runs = await runAllRetention(rules, context);
      for (const [dataType, counts] of Object.entries(runs)) {
        const { id, event } = buildAuditEvent({
          module: "Employee Information", action: "retention.run_completed", actor: { type: "system", id: "retention-job", display_name: "Retention job" },
          target: { type: "retention_run", id: dataType, display_name: `Retention run: ${dataType}` },
          description: `Retention run for ${dataType.replace("_", " ")}${settings.reportOnly ? " (report only)" : ""}`,
          metadata: { data_type: dataType, due_count: counts.due, anonymized_count: counts.anonymized, files_deleted_count: counts.filesDeleted, held_count: counts.held, failed_count: counts.failed, report_only: settings.reportOnly },
        });
        await db.query(`INSERT INTO public.hrms_audit_outbox (id, payload) VALUES ($1, $2::jsonb) ON CONFLICT (id) DO NOTHING`, [id, JSON.stringify(event)]);
        await deliverAuditEvents(db, id).catch(() => undefined);
      }
      return Response.json({ ok: true, expiredHolds: expired, careersAccountsRemoved: careersRemoved, reportOnly: settings.reportOnly, runs });
    } catch {
      console.error("Retention run failed");
      return Response.json({ error: "unavailable" }, { status: 503 });
    }
  };
}
