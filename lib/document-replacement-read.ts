import type { Database } from "./database";
import type { ReplacedFile, ReplacementRequest } from "./document-replacement";
import { matchDocumentType, type DocumentType } from "./offer-documents";
import type { PreviousFile } from "./document-replacement-write";

/** The files that were replaced on an Offer (newest first), by the Applicant or by Staff. Staff only: the Applicant endpoints never call this. */
export async function readReplacedFiles(db: Database, offerId: number): Promise<ReplacedFile[]> {
  const { rows } = await db.query<Omit<ReplacedFile, "replacedAt"> & { replacedAt: string }>(`
    SELECT id, document_type AS type, file_name AS "fileName", source, replaced_by AS "replacedBy", replaced_at AS "replacedAt"
    FROM public.hrms_document_file_history WHERE offer_id = $1 ORDER BY replaced_at DESC, id DESC`, [offerId]);
  return rows.map((row) => ({ ...row, replacedAt: new Date(row.replacedAt) }));
}

/** Every replacement request on an Offer (newest first) and the files that were replaced. Staff only. */
export async function readReplacements(db: Database, offerId: number): Promise<{ replacements: ReplacementRequest[]; history: ReplacedFile[] }> {
  const { rows: requests } = await db.query<Omit<ReplacementRequest, "requestedAt" | "resolvedAt"> & { requestedAt: string; resolvedAt: string | null }>(`
    SELECT id, document_type AS type, reason, reason_detail AS "reasonDetail", message, due_date::text AS "dueDate", status,
      requested_by_name AS "requestedBy", requested_at AS "requestedAt", resolved_at AS "resolvedAt", resolved_by_name AS "resolvedBy"
    FROM public.hrms_document_replacement_requests WHERE offer_id = $1 ORDER BY requested_at DESC, id DESC`, [offerId]);
  return {
    replacements: requests.map((row) => ({ ...row, requestedAt: new Date(row.requestedAt), resolvedAt: row.resolvedAt ? new Date(row.resolvedAt) : null })),
    history: await readReplacedFiles(db, offerId),
  };
}

/** The file that is current for a document right now: the Applicant's upload for the Offer, else the one sent with the Application. */
export async function currentFile(db: Database, offerId: number, type: DocumentType): Promise<PreviousFile> {
  const { rows: stored } = await db.query<{ fileId: string; fileName: string | null }>(
    `SELECT file_id AS "fileId", file_name AS "fileName" FROM public.hrms_offer_documents WHERE offer_id = $1 AND document_type = $2 AND status = 'Submitted' AND file_id IS NOT NULL`, [offerId, type]);
  if (stored[0]) return { fileRef: stored[0].fileId, fileName: stored[0].fileName, source: "upload" };
  const { rows } = await db.query<{ snapshot: { id: number; name?: string; requiredFor?: string }[] }>(`
    SELECT COALESCE(c.documents_snapshot, '[]'::jsonb) AS snapshot FROM public.hrms_offers o
    LEFT JOIN public.applications c ON c.id = o.application_id WHERE o.id = $1`, [offerId]);
  const sent = rows[0]?.snapshot.find((item) => matchDocumentType(item.requiredFor, item.name) === type);
  return sent ? { fileRef: String(sent.id), fileName: sent.name ?? null, source: "application" } : null;
}
