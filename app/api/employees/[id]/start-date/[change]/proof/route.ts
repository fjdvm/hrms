import { cookies } from "next/headers";
import { StartDateError, employeeStartDateFor } from "@/lib/employee-start-date";
import { SESSION_COOKIE } from "@/lib/portal/config";

const STATUS: Record<StartDateError["reason"], number> = { denied: 403, invalid: 401, unavailable: 503, validation: 400, "not-found": 404, locked: 409, stale: 409, proof: 400 };

/** Views the proof file of one start date change: redirects to a storage link made for this request, so it never goes stale on the page. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string; change: string }> }) {
  try {
    const { id, change } = await params;
    return await employeeStartDateFor((await cookies()).get(SESSION_COOKIE)?.value).viewProof(Number(id), Number(change));
  } catch (error) {
    if (!(error instanceof StartDateError)) throw error;
    return Response.json({ error: error.reason }, { status: STATUS[error.reason], headers: { "Cache-Control": "private, no-store" } });
  }
}
