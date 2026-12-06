// The file rules for replacing an Employee's document. No database or server imports, so the dialog (a client component) shares them.
import { cleanText, hasDisallowedText } from "./validators/text";

export const REPLACEMENT_TYPES: Record<string, string> = { "application/pdf": "PDF", "image/png": "Image", "image/jpeg": "Image", "image/webp": "Image" };
export const REPLACEMENT_ACCEPT = Object.keys(REPLACEMENT_TYPES).join(",");
export const REPLACEMENT_MAX_BYTES = 10 * 1024 * 1024;
export type ReplacementFile = { filename: string; contentType: string; size: number };

/** The name as it is kept: one line, extra spaces gone. */
export const cleanFileName = (value: unknown) => (typeof value === "string" ? cleanText(value) : "");

/** Why a file cannot replace a document, or null when it can. The dialog checks before uploading and the server checks again. */
export function replacementFileProblem(file: { filename?: unknown; contentType?: unknown; size?: unknown }): string | null {
  const name = cleanFileName(file.filename);
  if (!name || name.length > 200 || hasDisallowedText(name) || /[<>]/.test(name)) return "Give the file a name of up to 200 characters, without < or >.";
  if (typeof file.contentType !== "string" || !(file.contentType in REPLACEMENT_TYPES)) return "Attach a PDF or an image (PNG, JPEG or WebP).";
  if (typeof file.size !== "number" || !Number.isInteger(file.size) || file.size <= 0) return "That file is empty.";
  if (file.size > REPLACEMENT_MAX_BYTES) return "The file can be up to 10 MB.";
  return null;
}
