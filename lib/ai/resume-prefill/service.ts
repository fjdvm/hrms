import type { Database } from "@/lib/database";
import { runAi, type AiClient, type AiConfig, type AiFailure } from "@/lib/ai";
import { readCached, writeCached } from "./cache";
import { readResume, DEFAULT_MAX_CHARS, type PdfText } from "./extract";
import { contentHash, findResume, gatewayResumeBytes, type ResumeBytes } from "./files";
import { RESUME_IMAGE_USER, RESUME_SCHEMA, RESUME_SCHEMA_NAME, RESUME_SYSTEM_PROMPT, RESUME_USER_PREFIX } from "./prompt";
import type { Suggestions } from "./suggestions";
import { validateSuggestions } from "./validate";

/** The reply is capped: enough for a long résumé's fixed fields, never an essay. */
export const MAX_REPLY_TOKENS = 2000;

export type PrefillResult =
  | { ok: true; suggestions: Suggestions; cached: boolean }
  | { ok: false; reason: "not-found" | "not-a-resume" | "not-usable" | "unreadable" | "unusable" | "unavailable"; message: string | null };

export type PrefillDeps = {
  db: Database;
  bytes?: ResumeBytes;
  client?: AiClient;
  config?: AiConfig;
  now?: () => Date;
  maxChars?: number;
  pdf?: PdfText;
};

const QUIET = "Suggestions aren't available right now. You can fill in your profile yourself.";
const refusal = (reason: Extract<PrefillResult, { ok: false }>["reason"]): PrefillResult => ({ ok: false, reason, message: QUIET });

/**
 * Suggests profile entries from an Applicant's own résumé, advisory only (ADR-0006). The résumé text and the reply are never logged or
 * stored: the usage row holds counts, tokens, outcome and an error code, and the cache holds validated suggestions only.
 */
export async function prefillFromResume(applicantId: string, fileId: string, deps: PrefillDeps): Promise<PrefillResult> {
  const { db } = deps;
  const now = deps.now ?? (() => new Date());
  const found = await findResume(db, applicantId, fileId);
  if (!found.ok) return refusal(found.reason);

  let bytes: Uint8Array;
  let content;
  try {
    bytes = await (deps.bytes ?? gatewayResumeBytes())(fileId);
    content = await readResume(found.file, bytes, { maxChars: deps.maxChars ?? DEFAULT_MAX_CHARS, pdf: deps.pdf });
  } catch {
    return refusal("unreadable");
  }
  if (content.kind === "empty") return refusal("unusable");

  const hash = contentHash(bytes);
  const cached = await readCached(db, applicantId, hash, now());
  if (cached) return { ok: true, suggestions: cached, cached: true };

  const result = await runAi<Suggestions>({
    db, applicantId, feature: "resume-prefill", client: deps.client, config: deps.config, now,
    request: {
      system: RESUME_SYSTEM_PROMPT,
      user: content.kind === "text" ? RESUME_USER_PREFIX + content.text : RESUME_IMAGE_USER,
      image: content.kind === "image" ? { mime: content.mime, base64: content.base64 } : undefined,
      maxOutputTokens: MAX_REPLY_TOKENS, schemaName: RESUME_SCHEMA_NAME, schema: RESUME_SCHEMA,
    },
    parse: (output) => validateSuggestions(output),
  });
  if (!result.ok) return { ok: false, reason: (result as AiFailure).reason === "unusable" ? "unusable" : "unavailable", message: QUIET };
  await writeCached(db, applicantId, hash, result.value, now());
  return { ok: true, suggestions: result.value, cached: false };
}
