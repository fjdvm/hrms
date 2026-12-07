import { isCareersCaller, readBody, unauthorized } from "@/lib/careers-caller";
import { database } from "@/lib/database";
import { prefillFromResume } from "@/lib/ai/resume-prefill/service";

const HEADERS = { "Cache-Control": "private, no-store" };
const STATUS = { "not-found": 404, "not-a-resume": 422, "not-usable": 409, unreadable: 422, unusable: 422, unavailable: 503 } as const;

/**
 * Careers asks for suggestions from an Applicant's résumé (ADR-0002, ADR-0006). Body: `{ applicantId, fileId }`. The Applicant id is the
 * signed-in Applicant, sent by Careers server-side. Any refusal carries a plain message for the quiet fallback.
 */
export async function POST(request: Request) {
  if (!isCareersCaller(request)) return unauthorized();
  const body = await readBody(request);
  const applicantId = typeof body?.applicantId === "string" ? body.applicantId.trim() : "";
  const fileId = typeof body?.fileId === "string" ? body.fileId.trim() : "";
  if (!applicantId || !fileId || applicantId.length > 200 || fileId.length > 200) return Response.json({ error: "validation", message: "The request is not valid." }, { status: 400, headers: HEADERS });
  try {
    const result = await prefillFromResume(applicantId, fileId, { db: database });
    if (result.ok) return Response.json({ ok: true, suggestions: result.suggestions }, { headers: HEADERS });
    return Response.json({ error: result.reason, message: result.message }, { status: STATUS[result.reason], headers: HEADERS });
  } catch {
    console.error("[resume-prefill] failed");
    return Response.json({ error: "unavailable", message: "Suggestions aren't available right now. You can fill in your profile yourself." }, { status: 503, headers: HEADERS });
  }
}
