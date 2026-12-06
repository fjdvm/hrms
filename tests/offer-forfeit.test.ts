import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { dashboardRange } from "@/lib/dashboard";
import { needsAttentionSummary, offersSummary } from "@/lib/dashboard-data";
import { addDays, FORFEIT_REASON } from "@/lib/offer-deadline";
import { deliverOfferEmails } from "@/lib/offer-emails";
import { offersFor, type OfferTerms } from "@/lib/offers";
import { FAKE_PORTAL_URL, FAKE_SECRET, FAKE_SYSTEM, FakePortal, portalFetch } from "./fake-portal";

let db: PGlite;
let portal: FakePortal;
let handle: string;
const staff = { name: "Ada Okafor", username: "ada", email: "ada@example.test", role: "HR Officer" };
const terms: OfferTerms = { monthlySalary: 19000, startDate: "2099-11-03", employmentType: "Full-time", workSchedule: { days: [1, 2, 3, 4, 5, 6], start: "06:00", end: "14:00" }, probation: "6 months", reportsTo: "Paolo Garcia" };
const offers = (sessionHandle: string | undefined = handle) => offersFor(sessionHandle, db, async () => ["Paolo Garcia"]);
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
const REMARK = "Applicant is waiting on the NBI release";

beforeEach(async () => {
  db = new PGlite();
  await db.exec(await readFile(new URL("./fixtures/careers-job-postings.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("./fixtures/careers-applications.sql", import.meta.url), "utf8"));
  await db.exec(`CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text NOT NULL, email text NOT NULL UNIQUE)`);
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter((name) => name.endsWith(".sql")).sort()) await db.exec(await readFile(new URL(name, directory), "utf8"));
  await db.exec(`CREATE SCHEMA neon_auth; CREATE TABLE neon_auth."user" (id text PRIMARY KEY);`);
  portal = new FakePortal();
  handle = portal.signIn(staff, ["Job Postings", "Applications", "Interviews", "Offers"]);
  vi.stubGlobal("fetch", portalFetch(portal));
  vi.stubEnv("PORTAL_URL", FAKE_PORTAL_URL);
  vi.stubEnv("PORTAL_SYSTEM_NAME", FAKE_SYSTEM);
  vi.stubEnv("PORTAL_SYSTEM_SECRET", FAKE_SECRET);
  vi.stubEnv("HRMS_DEV_BYPASS", "");
});
afterEach(async () => {
  if (!db.closed) await db.close();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/** An Accepted Offer whose NBI and SSS documents were requested and are `daysLate` days past due (negative: still due later). */
async function acceptedOffer(daysLate: number, index = 1) {
  await db.query(`INSERT INTO job_postings (id,title,department,description,requirements,employment_type,location,required_documents,screening_criteria,status)
    VALUES ($1,'Cashier','Retail','','','Full time','Cainta branch','[]','[]','open')`, [`posting-${index}`]);
  await db.query(`INSERT INTO applicant_profiles VALUES ($1,'Live profile name',$2)`, [`person-${index}`, `person${index}@example.test`]);
  const applicationId = (await db.query<{ id: number }>(`INSERT INTO applications (applicant_id,job_posting_id,reference_number,status,profile_snapshot,documents_snapshot,consented_at)
    VALUES ($1,$2,$3,'Offer',$4::jsonb,'[]',now()) RETURNING id`, [`person-${index}`, `posting-${index}`, `REF-${index}`, JSON.stringify({ fullName: `Applicant ${index}` })])).rows[0].id;
  await db.query(`INSERT INTO hrms_application_stage_history (application_id, stage, reached_at) VALUES ($1, 'Offer', now() - interval '20 days')`, [applicationId]);
  const id = await offers().create(applicationId, terms);
  await offers().send(id, "2099-10-29");
  await offers().recordReply(id, { answer: "Accepted", repliedAt: new Date().toISOString(), sendAt: null });
  await offers().requestDocuments(id, { types: ["nbi", "sss"], dueDate: addDays(today(), 30) });
  await db.query(`UPDATE hrms_offer_documents SET due_date = $2 WHERE offer_id = $1`, [id, addDays(today(), -daysLate)]);
  await db.query(`DELETE FROM hrms_offer_emails`);
  return { id, applicationId, due: addDays(today(), -daysLate) };
}
const extension = (days: number, due: string, over: Record<string, unknown> = {}) => ({ newDueDate: addDays(due, days), remark: REMARK, emailApplicant: false, ...over });
const status = async (applicationId: number) => (await db.query<{ status: string }>(`SELECT status FROM applications WHERE id = $1`, [applicationId])).rows[0].status;
const outbox = async () => (await db.query<{ payload: Record<string, any> }>(`SELECT payload FROM hrms_audit_outbox ORDER BY id`)).rows.map((row) => row.payload); // eslint-disable-line @typescript-eslint/no-explicit-any
const emails = async () => (await db.query<{ id: string; payload: Record<string, string> }>(`SELECT id, payload FROM hrms_offer_emails ORDER BY id`)).rows;

it("shows days overdue and the submitted count only on an Accepted Offer with documents past due", async () => {
  const { id } = await acceptedOffer(3);
  const checklist = await offers().documents(id);
  expect(checklist.deadline).toMatchObject({ overdue: true, daysOverdue: 3, extension: null });
  expect(checklist.submitted).toBe(0);
  const later = await acceptedOffer(-2, 2);
  expect((await offers().documents(later.id)).deadline).toMatchObject({ overdue: false, daysOverdue: 0 });
});

it("gives one extension of up to 7 days with the remark, actor and time on record", async () => {
  const { id, due } = await acceptedOffer(5);
  await offers().extendDocumentDeadline(id, extension(5, due));
  const checklist = await offers().documents(id);
  expect(checklist.deadline).toMatchObject({ dueDate: today(), overdue: false, extension: { previousDueDate: due, newDueDate: today(), remark: REMARK, actorName: "Ada Okafor", emailed: false } });
  expect(checklist.deadline.extension?.extendedAt).toBeInstanceOf(Date);
  expect(checklist.items.filter((item) => item.dueDate === today())).toHaveLength(2);
});

it("refuses a second extension, however small", async () => {
  const { id, due } = await acceptedOffer(5);
  await offers().extendDocumentDeadline(id, extension(5, due));
  await db.query(`UPDATE hrms_offer_documents SET due_date = $2 WHERE offer_id = $1`, [id, due]);
  await expect(offers().extendDocumentDeadline(id, extension(1, due))).rejects.toMatchObject({ reason: "conflict" });
  expect((await db.query(`SELECT 1 FROM hrms_offer_deadline_extensions`)).rows).toHaveLength(1);
});

it("refuses more than 7 days after the current due date, a date not after it, a past date and a bad date", async () => {
  const { id, due } = await acceptedOffer(3);
  for (const newDueDate of [addDays(due, 8), due, addDays(due, -1), "2026-02-30", "soon", ""]) {
    await expect(offers().extendDocumentDeadline(id, extension(1, due, { newDueDate }))).rejects.toMatchObject({ reason: "validation" });
  }
  expect((await db.query(`SELECT 1 FROM hrms_offer_deadline_extensions`)).rows).toHaveLength(0);
  await offers().extendDocumentDeadline(id, extension(7, due));
});

it("requires a remark and refuses control characters, an over-long one and a missing email choice", async () => {
  const { id, due } = await acceptedOffer(3);
  for (const remark of ["", "   ", "x".repeat(301), "bad\u0007text", undefined, 5]) {
    await expect(offers().extendDocumentDeadline(id, extension(3, due, { remark }))).rejects.toMatchObject({ reason: "validation" });
  }
  await expect(offers().extendDocumentDeadline(id, extension(3, due, { emailApplicant: undefined }))).rejects.toMatchObject({ reason: "validation" });
  await offers().extendDocumentDeadline(id, extension(3, due, { remark: "  waiting   on NBI  " }));
  expect((await offers().documents(id)).deadline.extension?.remark).toBe("waiting on NBI");
});

it("refuses an extension when the documents are not overdue, or the Offer is not Accepted, and without the Module", async () => {
  const early = await acceptedOffer(-5);
  await expect(offers().extendDocumentDeadline(early.id, extension(1, early.due))).rejects.toMatchObject({ reason: "conflict" });
  const other = portal.signIn(staff, ["Training"]);
  const { id, due } = await acceptedOffer(2, 2);
  await expect(offers(other).extendDocumentDeadline(id, extension(1, due))).rejects.toMatchObject({ reason: "denied" });
  await expect(offers(other).forfeit(id)).rejects.toMatchObject({ reason: "denied" });
});

it("emails the applicant only the new deadline when chosen, and sends nothing otherwise", async () => {
  const quiet = await acceptedOffer(3);
  await offers().extendDocumentDeadline(quiet.id, extension(3, quiet.due));
  expect(await emails()).toHaveLength(0);
  const loud = await acceptedOffer(3, 2);
  await offers().extendDocumentDeadline(loud.id, extension(3, loud.due, { emailApplicant: true }));
  const [email] = await emails();
  expect(email.id).toMatch(/^offer\.deadline:/);
  expect(email.payload).toMatchObject({ to: "person2@example.test", app: "careers" });
  expect(email.payload.body).toContain(new Date(`${addDays(loud.due, 3)}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }));
  expect(email.payload.body).not.toContain(REMARK);
  expect(email.payload.body).not.toMatch(/NBI|SSS/);
});

it("records an Audit event for the extension with no remark, name or file in it", async () => {
  const { id, due } = await acceptedOffer(3);
  await offers().extendDocumentDeadline(id, extension(4, due, { emailApplicant: true }));
  const [event] = await outbox();
  expect(event).toMatchObject({ source: "HRMS", module: "Recruitment and Hiring", action: "offer.document_deadline_extended", outcome: "success",
    metadata: { offer_id: id, extension_days: 4, applicant_emailed: true } });
  expect(JSON.stringify(event)).not.toMatch(new RegExp(`${REMARK}|Applicant 1|person1@example`));
});

it("forfeits in one step: Rejected with the fixed reason, the applicant email and the Audit event", async () => {
  const { id, applicationId } = await acceptedOffer(4);
  await offers().forfeit(id);
  expect(await status(applicationId)).toBe("Rejected");
  expect((await db.query<{ reason: string }>(`SELECT reason FROM hrms_application_activity WHERE application_id = $1`, [applicationId])).rows.map((row) => row.reason)).toEqual([FORFEIT_REASON]);
  expect(FORFEIT_REASON).toBe("Offer forfeited: documents not submitted");
  const [email] = await emails();
  expect(email).toMatchObject({ id: `offer.forfeit:${id}`, payload: { to: "person1@example.test", app: "careers" } });
  expect(email.payload.title).toMatch(/has ended/);
  const [event] = await outbox();
  expect(event).toMatchObject({ module: "Recruitment and Hiring", action: "offer.forfeited", metadata: { offer_id: id, documents_submitted: 0, extension_used: false } });
  expect((await offers().list("Forfeited")).rows.map((row) => row.id)).toEqual([id]);
  expect((await offers().list("Accepted")).rows).toHaveLength(0);
  await expect(offers().forfeit(id)).rejects.toMatchObject({ reason: "conflict" });
});

it("changes nothing when any part of a forfeit fails", async () => {
  const { id, applicationId } = await acceptedOffer(4);
  await db.exec(`DROP TABLE hrms_offer_emails`);
  await expect(offers().forfeit(id)).rejects.toBeTruthy();
  expect(await status(applicationId)).toBe("Offer");
  expect((await db.query(`SELECT forfeited_at FROM hrms_offers WHERE id = $1`, [id])).rows[0]).toEqual({ forfeited_at: null });
  expect(await outbox()).toHaveLength(0);
});

it("forfeits only an Offer with documents missing, and records whether an extension was used", async () => {
  const { id, due } = await acceptedOffer(4);
  await offers().extendDocumentDeadline(id, extension(1, due, { newDueDate: today() }));
  await offers().forfeit(id);
  expect((await outbox()).find((event) => event.action === "offer.forfeited")?.metadata).toMatchObject({ extension_used: true });
  const done = await acceptedOffer(4, 2);
  await db.query(`INSERT INTO hrms_offer_documents (offer_id, document_type, status, file_id, file_name) SELECT $1, t, 'Submitted', 'f', 'f.pdf'
    FROM unnest(ARRAY['resume','valid-id','nbi','health','sss','philhealth','pagibig']) t ON CONFLICT (offer_id, document_type) DO UPDATE SET status = 'Submitted'`, [done.id]);
  await expect(offers().forfeit(done.id)).rejects.toMatchObject({ reason: "conflict" });
});

it("never forfeits by date alone: overdue documents, reads and the email job leave the Application at Offer", async () => {
  const { id, applicationId } = await acceptedOffer(90);
  await offers().documents(id);
  await needsAttentionSummary(new Date(), db);
  await deliverOfferEmails(db);
  expect(await status(applicationId)).toBe("Offer");
  expect((await offers().documents(id)).deadline.overdue).toBe(true);
});

it("counts a forfeited Offer as decided and not accepted, and drops it from needs-attention", async () => {
  const { id } = await acceptedOffer(4);
  const now = new Date();
  expect((await needsAttentionSummary(now, db)).missingDocuments).toBe(1);
  await offers().forfeit(id);
  expect((await needsAttentionSummary(now, db)).missingDocuments).toBe(0);
  expect(await offersSummary(dashboardRange("this-month", now), db)).toEqual({ current: { accepted: 0, decided: 1 }, previous: { accepted: 0, decided: 0 } });
});

it("refuses documents and hiring on a forfeited Offer", async () => {
  const { id } = await acceptedOffer(4);
  await offers().forfeit(id);
  await expect(offers().hire(id)).rejects.toMatchObject({ reason: "conflict" });
  await expect(offers().requestDocuments(id, { types: ["nbi"], dueDate: addDays(today(), 3) })).rejects.toMatchObject({ reason: "conflict" });
  expect((await offers().documents(id)).canRequest).toBe(false);
});

it("cannot extend a deadline that passed over 7 days ago to a date that has not passed", async () => {
  const { id, due } = await acceptedOffer(10);
  await expect(offers().extendDocumentDeadline(id, extension(7, due))).rejects.toMatchObject({ reason: "validation" });
  await offers().forfeit(id);
});

it("keeps an optional forfeit remark for staff only: not in the email or the Audit event", async () => {
  const { id } = await acceptedOffer(4);
  await offers().forfeit(id, "  Called twice,   no reply ");
  expect((await db.query(`SELECT forfeit_remark FROM hrms_offers WHERE id = $1`, [id])).rows[0]).toEqual({ forfeit_remark: "Called twice, no reply" });
  expect((await offers().detail(id)).activity.find((entry) => entry.kind === "forfeited")?.detail).toBe("Documents not submitted · Called twice, no reply");
  expect(JSON.stringify(await emails())).not.toContain("Called twice");
  expect(JSON.stringify(await outbox())).not.toContain("Called twice");
});

it("forfeits without a remark, and refuses a bad or over-long one", async () => {
  const { id } = await acceptedOffer(4);
  for (const remark of ["x".repeat(301), "bad\u0007text"]) await expect(offers().forfeit(id, remark)).rejects.toMatchObject({ reason: "validation" });
  await offers().forfeit(id);
  expect((await db.query(`SELECT forfeit_remark FROM hrms_offers WHERE id = $1`, [id])).rows[0]).toEqual({ forfeit_remark: null });
});
