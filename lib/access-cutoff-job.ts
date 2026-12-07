import { database, type Database } from "./database";
import { syncDueAccessCutoffs } from "./access-cutoff-sync";
import { portalAccessCutOff, type AccessCutOffPortal } from "./portal/access-cutoff";

/**
 * `GET /api/cron/access-cutoffs`, every 15 minutes (`.github/workflows/access-cutoffs.yml`): resends every unconfirmed access cut-off
 * whose backoff has passed. A delivery retry, never a read of the Portal's data: it sends what HRMS already decided, and a repeat is safe
 * because the Portal treats a repeated cut-off or withdrawal as a no-op.
 */
export function accessCutoffsJob(db: Database = database, portal: AccessCutOffPortal = portalAccessCutOff, now: () => Date = () => new Date()) {
  return async (request: Request): Promise<Response> => {
    const secret = process.env.CRON_SECRET;
    if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return Response.json({ error: "Unauthorized" }, { status: 401 });
    try {
      return Response.json({ ok: true, ...(await syncDueAccessCutoffs(db, portal, now())) });
    } catch {
      console.error("Access cut-off retries failed");
      return Response.json({ error: "unavailable" }, { status: 503 });
    }
  };
}
