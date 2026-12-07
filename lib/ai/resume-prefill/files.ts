import { createHash } from "node:crypto";
import type { Database } from "@/lib/database";
import { gatewayDocumentFiles } from "@/lib/document-files";

/** What may be read: a PDF, or a JPG or PNG image. Anything else is not a résumé for prefill. */
export const RESUME_TYPES = ["application/pdf", "image/jpeg", "image/png"] as const;
export const MAX_RESUME_BYTES = 10 * 1024 * 1024;

export type ResumeFile = { fileId: string; contentType: string };
export type ResumeLookup = { ok: true; file: ResumeFile } | { ok: false; reason: "not-found" | "not-a-resume" | "not-usable" };

/**
 * The Applicant's own document, by its file id. It must belong to them, have passed the file checks (`confirmed_at`: Careers sets it only
 * after file-storage confirms the file), and be a type a résumé comes in. One answer for "not yours" and "does not exist".
 */
export async function findResume(db: Database, applicantId: string, fileId: string): Promise<ResumeLookup> {
  const { rows } = await db.query<{ file_id: string; content_type: string; size: number; confirmed_at: Date | null }>(
    `SELECT file_id, content_type, size, confirmed_at FROM public.applicant_documents WHERE applicant_id = $1 AND file_id = $2`,
    [applicantId, fileId],
  );
  const row = rows[0];
  if (!row) return { ok: false, reason: "not-found" };
  if (!row.confirmed_at) return { ok: false, reason: "not-usable" };
  if (!(RESUME_TYPES as readonly string[]).includes(row.content_type) || row.size > MAX_RESUME_BYTES) return { ok: false, reason: "not-a-resume" };
  return { ok: true, file: { fileId: row.file_id, contentType: row.content_type } };
}

/** The seam to file-storage: the file's bytes by id (tests pass a fake). Production asks the gateway for a short-lived link, then reads it. */
export type ResumeBytes = (fileId: string) => Promise<Uint8Array>;

export function gatewayResumeBytes(viewUrl = gatewayDocumentFiles().viewUrl, fetcher: typeof fetch = fetch): ResumeBytes {
  return async (fileId) => {
    const response = await fetcher(await viewUrl(fileId), { cache: "no-store", signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error("Résumé file unavailable");
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength > MAX_RESUME_BYTES) throw new Error("Résumé file too large");
    return bytes;
  };
}

export const contentHash = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex");
