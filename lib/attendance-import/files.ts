import { gatewayMaterialFiles } from "../training-material-files";
import { problemForReason, type FileProblem } from "./file-messages";

/** What the import needs from file-storage, one operation each, through the api-gateway; replace with a fake in tests. */
export type ImportFiles = {
  /** Asks for an upload address for a Private, Temporary File: file-storage discards one nobody finishes with. */
  requestUpload(file: { filename: string; contentType: string; size: number }): Promise<{ fileId: string; uploadUrl: string }>;
  /** Runs file-storage's checks (real type, malware scan). Returns null when the file is Active, else why not. */
  confirm(fileId: string): Promise<FileProblem | null>;
  /** The bytes of one of these import files, or null when the id is not one (not temporary, not a spreadsheet name). */
  read(fileId: string): Promise<Uint8Array | null>;
  /** Deletes an import file. A retry is harmless. */
  remove(fileId: string): Promise<void>;
};

const SPREADSHEET_NAME = /\.(xls|xlsx|csv)$/i;

export function gatewayImportFiles(): ImportFiles {
  const materials = gatewayMaterialFiles();
  const call = async (path: string, init: RequestInit = {}) => {
    const baseUrl = process.env.API_GATEWAY_URL;
    const callerKey = process.env.API_GATEWAY_CALLER_KEY;
    if (!baseUrl || !callerKey) throw new Error("Attendance import is not configured");
    return fetch(`${baseUrl.replace(/\/$/, "")}${path}`, {
      ...init, headers: { Authorization: `Bearer ${callerKey}`, ...(init.body ? { "Content-Type": "application/json" } : {}) }, cache: "no-store", signal: AbortSignal.timeout(30000),
    });
  };
  const id = (fileId: string) => encodeURIComponent(fileId);
  /** Only a Temporary spreadsheet is an import file, so this can never read or delete someone's document by its id. */
  async function importFile(fileId: string): Promise<{ url: string } | null> {
    const response = await call(`/files/${id(fileId)}`);
    if (!response.ok) throw new Error("File unavailable");
    const view = (await response.json()) as { url?: unknown; retentionType?: unknown; filename?: unknown };
    if (typeof view.url !== "string" || new URL(view.url).protocol !== "https:") throw new Error("Invalid File address");
    if (view.retentionType !== "temporary" || typeof view.filename !== "string" || !SPREADSHEET_NAME.test(view.filename)) return null;
    return { url: view.url };
  }
  return {
    async requestUpload(file) {
      const response = await call("/files", { method: "POST", body: JSON.stringify({ ...file, visibility: "private", retentionType: "temporary" }) });
      if (!response.ok) throw new Error("File upload could not be requested");
      const body = (await response.json()) as { id?: unknown; uploadUrl?: unknown };
      if (typeof body.id !== "string" || typeof body.uploadUrl !== "string" || new URL(body.uploadUrl).protocol !== "https:") throw new Error("Invalid upload address");
      return { fileId: body.id, uploadUrl: body.uploadUrl };
    },
    async confirm(fileId) {
      const response = await call(`/files/${id(fileId)}/confirm`, { method: "POST" });
      if (response.ok) return null;
      if (response.status === 503) return "scanner-unavailable";
      if (response.status === 422) return problemForReason(((await response.json().catch(() => ({}))) as { reason?: string }).reason);
      throw new Error("File upload could not be confirmed");
    },
    async read(fileId) {
      const found = await importFile(fileId);
      if (!found) return null;
      const response = await fetch(found.url, { cache: "no-store", signal: AbortSignal.timeout(30000) });
      if (!response.ok) throw new Error("File unavailable");
      return new Uint8Array(await response.arrayBuffer());
    },
    async remove(fileId) {
      if (await importFile(fileId).catch(() => null)) await materials.remove(fileId);
    },
  };
}
