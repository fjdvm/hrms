import type { Database } from "./database";

/** HR-ATS rule: one request per Interview, and none within 24 hours of it. */
export const RESCHEDULE_NOTICE_HOURS = 24;
export const RESCHEDULE_NOTE_MAX = 500;

export type RescheduleRefusal = "not-found" | "not-scheduled" | "too-late" | "already-asked" | "past-time";
export class RescheduleError extends Error {
  constructor(public readonly reason: RescheduleRefusal | "validation") {
    super(`Reschedule request: ${reason}`);
  }
}

export const rescheduleMessages: Record<RescheduleRefusal | "validation", string> = {
  validation: "The request is not valid.",
  "not-found": "No such application for this applicant.",
  "not-scheduled": "There is no interview to move.",
  "too-late": `An interview can only be moved at least ${RESCHEDULE_NOTICE_HOURS} hours before it starts.`,
  "already-asked": "You have already asked to move this interview.",
  "past-time": "Choose a day and time that haven't passed yet.",
};

type Input = Record<string, unknown>;

/**
 * Records the Applicant's request on their current Interview and queues one notice for the Staff who hold Applications, in one statement.
 * Careers is already signed in as the Applicant; HRMS checks the Application belongs to that id.
 */
export async function recordRescheduleRequest(db: Database, input: Input, now: Date = new Date()): Promise<void> {
  const { applicantId, referenceNumber, preferredAt, note } = input;
  if (typeof applicantId !== "string" || !applicantId.trim() || typeof referenceNumber !== "string" || !/^BR-\d{8}-[A-Z0-9]{8}$/.test(referenceNumber)
    || typeof preferredAt !== "string" || Number.isNaN(Date.parse(preferredAt)) || typeof note !== "string" || note.length > RESCHEDULE_NOTE_MAX) throw new RescheduleError("validation");
  const preferred = new Date(preferredAt);
  if (preferred.getTime() <= now.getTime()) throw new RescheduleError("past-time");
  const { rows } = await db.query<{ interviewId: number | null; startsAt: string | null; name: string; asked: boolean }>(`
    SELECT i.id AS "interviewId", i.starts_at AS "startsAt", c.profile_snapshot->>'fullName' AS name,
      EXISTS (SELECT 1 FROM public.hrms_reschedule_requests r WHERE r.interview_id = i.id) AS asked
    FROM public.applications c
    LEFT JOIN LATERAL (SELECT id, starts_at FROM public.hrms_application_interviews WHERE application_id = c.id AND result IS NULL ORDER BY starts_at DESC, id DESC LIMIT 1) i ON true
    WHERE c.reference_number = $1 AND c.applicant_id = $2`, [referenceNumber, applicantId.trim()]);
  const found = rows[0];
  if (!found) throw new RescheduleError("not-found");
  if (!found.interviewId || !found.startsAt) throw new RescheduleError("not-scheduled");
  if (found.asked) throw new RescheduleError("already-asked");
  if (new Date(found.startsAt).getTime() - now.getTime() < RESCHEDULE_NOTICE_HOURS * 3_600_000) throw new RescheduleError("too-late");
  const { rows: saved } = await db.query<{ done: boolean }>(`
    WITH req AS (
      INSERT INTO public.hrms_reschedule_requests (interview_id, application_id, applicant_id, preferred_at, note)
      SELECT $1, c.id, c.applicant_id, $3::timestamptz, $4 FROM public.applications c WHERE c.reference_number = $2 AND c.applicant_id = $5
      ON CONFLICT (interview_id) DO NOTHING RETURNING interview_id, application_id
    ), notice AS (
      INSERT INTO public.hrms_staff_notifications (id, payload)
      SELECT 'application.reschedule:' || interview_id, jsonb_build_object('type', 'application.reschedule',
        'title', 'Reschedule requested: ' || $6::text, 'body', $6::text || ' asked to move their interview.', 'link', '/applicants/' || application_id)
      FROM req ON CONFLICT (id) DO NOTHING
    )
    SELECT EXISTS (SELECT 1 FROM req) AS done`,
    [found.interviewId, referenceNumber, preferred.toISOString(), note.trim(), applicantId.trim(), found.name ?? "An applicant"]);
  if (!saved[0].done) throw new RescheduleError("already-asked");
}

export type RescheduleRequest = { interviewId: number; preferredAt: Date; note: string; requestedAt: Date };

/**
 * The Applicant's requests to move the Interviews of one Application, for HR's Interview card. Best effort: a database that has not had
 * migration 0084 yet reads as no requests, so the Applicant page still opens.
 */
export async function readRescheduleRequests(db: Database, applicationId: number): Promise<RescheduleRequest[]> {
  try {
    const { rows } = await db.query<{ interviewId: number; preferredAt: string; note: string; requestedAt: string }>(
      `SELECT interview_id AS "interviewId", preferred_at AS "preferredAt", note, created_at AS "requestedAt" FROM public.hrms_reschedule_requests WHERE application_id = $1`, [applicationId]);
    return rows.map((row) => ({ ...row, preferredAt: new Date(row.preferredAt), requestedAt: new Date(row.requestedAt) }));
  } catch {
    return [];
  }
}
