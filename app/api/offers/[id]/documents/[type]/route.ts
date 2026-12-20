import { cookies } from "next/headers";
import { OfferError } from "@/lib/offers";
import { viewOfferDocument } from "@/lib/offer-document-view";
import { SESSION_COOKIE } from "@/lib/portal/config";

/** Views one document an Applicant uploaded for an Offer, the current file after any replacement. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string; type: string }> }) {
  try {
    const { id, type } = await params;
    return await viewOfferDocument((await cookies()).get(SESSION_COOKIE)?.value, Number(id), type);
  } catch (error) {
    if (!(error instanceof OfferError)) throw error;
    const status = { denied: 403, invalid: 401, unavailable: 503, validation: 400, "not-found": 404, conflict: 409 }[error.reason];
    return Response.json({ error: error.reason }, { status, headers: { "Cache-Control": "private, no-store" } });
  }
}
