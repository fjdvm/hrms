import { PortalNoticeError, portalNoticeReceiver } from "@/lib/portal-access-notice";
import { readBody, unauthorized } from "@/lib/careers-caller";
import { isPortalCaller } from "@/lib/portal/webhook";

const headers = { "Cache-Control": "private, no-store" };

/**
 * The Portal tells HRMS an Administrator turned a Staff member's access off, scheduled it, or turned it back on (contract in issue #683).
 * Body: `{ id, reference|null, workEmail, state: "deactivated"|"scheduled"|"reactivated", cutOffAt|null, reason|null, actor, occurredAt }`.
 * Answers 200 for every valid delivery, a repeat, an out-of-order one and one that matches no Employee included, so the Portal stops retrying.
 */
export async function POST(request: Request) {
  if (!isPortalCaller(request)) return unauthorized();
  const body = await readBody(request);
  try {
    const { matched } = await portalNoticeReceiver().receive(body);
    return Response.json({ ok: true, matched }, { headers });
  } catch (error) {
    if (error instanceof PortalNoticeError) return Response.json({ error: error.reason }, { status: 400, headers });
    console.error("Portal access notice failed");
    return Response.json({ error: "unavailable" }, { status: 503, headers });
  }
}
