import type { ResumeFile } from "./files";

/** What the AI will read: trimmed text, or an image. `text` is empty only for a scan with nothing readable. */
export type ResumeContent = { kind: "text"; text: string } | { kind: "image"; mime: string; base64: string } | { kind: "empty" };

export const DEFAULT_MAX_CHARS = 12_000;
export type PdfText = (bytes: Uint8Array) => Promise<string>;

/** Real PDF text extraction (unpdf, no native code). A damaged file throws; the caller treats that as unusable. */
export const pdfText: PdfText = async (bytes) => {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const { text } = await extractText(await getDocumentProxy(new Uint8Array(bytes)), { mergePages: true });
  return text;
};

/** Collapses whitespace and cuts to the size cap, so one call can never be expensive. */
export const trimText = (text: string, max: number): string => text.replace(/\s+/g, " ").trim().slice(0, max);

export async function readResume(file: ResumeFile, bytes: Uint8Array, options: { maxChars?: number; pdf?: PdfText } = {}): Promise<ResumeContent> {
  if (file.contentType === "application/pdf") {
    const text = trimText(await (options.pdf ?? pdfText)(bytes), options.maxChars ?? DEFAULT_MAX_CHARS);
    return text.length >= 20 ? { kind: "text", text } : { kind: "empty" };
  }
  return { kind: "image", mime: file.contentType, base64: Buffer.from(bytes).toString("base64") };
}
