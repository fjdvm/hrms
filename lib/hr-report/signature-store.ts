import { database, type Database } from "../database";
import { SIGNATURE_MAX_BYTES, SIGNATURE_REFUSED, SIGNATURE_TYPES } from "./signature-terms";
import { gatewayMaterialFiles, type MaterialFiles } from "../training-material-files";

export { SIGNATURE_MAX_BYTES, SIGNATURE_REFUSED, SIGNATURE_TYPES };

export class SignatureRefused extends Error {}

const EXTENSIONS: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

/**
 * The Saved signature of one Staff member: at most one, kept as a Private File in file-storage, with its id in `hrms_staff_signatures`. It is never put in an
 * Audit Event or a log. Replacing or deleting it deletes the old File, and a File that cannot be deleted keeps its row so the next try can finish it.
 */
export function signatureStore(db: Database = database, files: MaterialFiles = gatewayMaterialFiles()) {
  const current = async (staffKey: string) =>
    (await db.query<{ fileId: string }>(`SELECT file_id AS "fileId" FROM public.hrms_staff_signatures WHERE staff_id = $1`, [staffKey])).rows[0]?.fileId ?? null;

  /** A short-lived address to show the saved signature, or null when there is none. */
  async function view(staffKey: string): Promise<string | null> {
    const fileId = await current(staffKey);
    return fileId ? files.viewUrl(fileId) : null;
  }

  /** Asks file-storage for an upload address after checking the type and size. */
  async function begin(file: { contentType: string; size: number }) {
    if (!(SIGNATURE_TYPES as readonly string[]).includes(file.contentType) || !Number.isInteger(file.size) || file.size <= 0 || file.size > SIGNATURE_MAX_BYTES) throw new SignatureRefused(SIGNATURE_REFUSED);
    return files.requestUpload({ filename: `signature.${EXTENSIONS[file.contentType]}`, contentType: file.contentType, size: file.size });
  }

  /** Confirms the upload (file-storage checks the real type and scans it), makes it the Staff member's signature and deletes the one it replaces. */
  async function commit(staffKey: string, fileId: string): Promise<void> {
    await files.confirm(fileId);
    const previous = await current(staffKey);
    await db.query(
      `INSERT INTO public.hrms_staff_signatures (staff_id, file_id) VALUES ($1, $2)
       ON CONFLICT (staff_id) DO UPDATE SET file_id = EXCLUDED.file_id, updated_at = clock_timestamp()`, [staffKey, fileId]);
    if (previous && previous !== fileId) await files.remove(previous).catch(() => undefined);
  }

  /** Deletes the File first, then the row, so a failed delete leaves the row to retry. */
  async function remove(staffKey: string): Promise<void> {
    const fileId = await current(staffKey);
    if (!fileId) return;
    await files.remove(fileId);
    await db.query(`DELETE FROM public.hrms_staff_signatures WHERE staff_id = $1`, [staffKey]);
  }

  return { view, begin, commit, remove };
}
