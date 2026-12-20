import { database, type Database } from "./database";
import { gatewayDocumentFiles, type DocumentFiles } from "./document-files";
import { DOCUMENT_TYPES, type DocumentType } from "./offer-documents";
import { OfferError } from "./offers";
import { accessFor } from "./portal/access";

/**
 * Opens a Pre-employment Document the Applicant uploaded for an Offer (including one that replaced an earlier file): checks the Staff member holds
 * Offers, then redirects to a storage link made for this request, so it never goes stale on the page.
 */
export async function viewOfferDocument(sessionHandle: string | undefined, offerId: number, type: string, db: Database = database, files: DocumentFiles = gatewayDocumentFiles()): Promise<Response> {
  const access = await accessFor(sessionHandle).check("Offers");
  if (access.decision !== "allowed") throw new OfferError(access.decision);
  if (!Number.isInteger(offerId) || offerId <= 0 || offerId > 2_147_483_647 || !DOCUMENT_TYPES.includes(type as DocumentType)) throw new OfferError("validation");
  const { rows } = await db.query<{ fileId: string | null }>(
    `SELECT file_id AS "fileId" FROM public.hrms_offer_documents WHERE offer_id = $1 AND document_type = $2 AND status = 'Submitted'`, [offerId, type]);
  if (!rows[0]?.fileId) throw new OfferError("not-found");
  try {
    return new Response(null, { status: 307, headers: { Location: await files.viewUrl(rows[0].fileId), "Cache-Control": "private, no-store" } });
  } catch {
    console.error("Offer Document File unavailable", { offerId, type });
    throw new OfferError("not-found");
  }
}
