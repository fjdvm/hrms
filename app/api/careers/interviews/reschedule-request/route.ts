import { after } from "next/server";
import { isCareersCaller, readBody, unauthorized } from "@/lib/careers-caller";
import { database } from "@/lib/database";
import { RescheduleError, recordRescheduleRequest, rescheduleMessages } from "@/lib/reschedule-requests";
import { deliverStaffNotifications } from "@/lib/staff-notifications";

/** Careers tells HRMS an Applicant asked to move their Interview. Body: `{ applicantId, referenceNumber, preferredAt, note }`. */
export async function POST(request: Request) {
  if (!isCareersCaller(request)) return unauthorized();
  const body = await readBody(request);
  const headers = { "Cache-Control": "private, no-store" };
  try {
    if (!body) throw new RescheduleError("validation");
    await recordRescheduleRequest(database, body);
  } catch (error) {
    if (!(error instanceof RescheduleError)) {
      console.error("Careers reschedule request failed");
      return Response.json({ error: "unavailable", message: "Something went wrong. Try again." }, { status: 503, headers });
    }
    const status = error.reason === "validation" ? 400 : error.reason === "not-found" ? 404 : 409;
    return Response.json({ error: error.reason, message: rescheduleMessages[error.reason] }, { status, headers });
  }
  after(() => deliverStaffNotifications());
  return Response.json({ ok: true }, { headers });
}
