import { cookies } from "next/headers";
import { ResignationError, employeeResignationFor } from "@/lib/employee-resignation";
import { SESSION_COOKIE } from "@/lib/portal/config";

const STATUS: Record<ResignationError["reason"], number> = { denied: 403, invalid: 401, unavailable: 503, validation: 400, "not-found": 404, locked: 409, exists: 409, none: 404, stale: 409, proof: 400 };

/** Views the letter (HR-sensitive permission) or the cancellation proof of one resignation: redirects to a storage link made for this request. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string; resignation: string; file: string }> }) {
  try {
    const { id, resignation, file } = await params;
    if (file !== "letter" && file !== "proof") return Response.json({ error: "not-found" }, { status: 404 });
    return await employeeResignationFor((await cookies()).get(SESSION_COOKIE)?.value).viewFile(Number(id), Number(resignation), file);
  } catch (error) {
    if (!(error instanceof ResignationError)) throw error;
    return Response.json({ error: error.reason }, { status: STATUS[error.reason], headers: { "Cache-Control": "private, no-store" } });
  }
}
