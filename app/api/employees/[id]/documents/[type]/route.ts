import { cookies } from "next/headers";
import { EmployeeError, employeesFor } from "@/lib/employees";
import { SESSION_COOKIE } from "@/lib/portal/config";

/** Views one Pre-employment Document: redirects to a storage link made for this request, so it never goes stale on the page. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string; type: string }> }) {
  try {
    const { id, type } = await params;
    return await employeesFor((await cookies()).get(SESSION_COOKIE)?.value).viewDocument(Number(id), type);
  } catch (error) {
    if (!(error instanceof EmployeeError)) throw error;
    const status = { denied: 403, invalid: 401, unavailable: 503, validation: 400, "not-found": 404 }[error.reason];
    return Response.json({ error: error.reason }, { status, headers: { "Cache-Control": "private, no-store" } });
  }
}
