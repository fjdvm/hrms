import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { careersOffersFor } from "@/lib/careers-offers";
import { isReplacementOverdue, type ReplacementInput } from "@/lib/document-replacement";
import { addDays } from "@/lib/offer-deadline";
import { offersFor, type OfferTerms } from "@/lib/offers";
import { FAKE_PORTAL_URL, FAKE_SECRET, FAKE_SYSTEM, FakePortal, portalFetch } from "./fake-portal";

let db: PGlite;
let portal: FakePortal;
let handle: string;
const staff = { name: "Ada Okafor", username: "ada", email: "ada@example.test", role: "HR Officer" };
const terms: OfferTerms = { monthlySalary: 19000, startDate: "2099-11-03", employmentType: "Full-time", workSchedule: { days: [1, 2, 3, 4, 5, 6], start: "06:00", end: "14:00" }, probation: "6 months", reportsTo: "Paolo Garcia" };
const offers = (sessionHandle: string | undefined = handle) => offersFor(sessionHandle, db, async () => ["Paolo Garcia"]);
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
const REASON_TEXT = "Scan shows another person";
const MESSAGE = "Please send a clearer copy of your clearance";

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

/** A Sent Offer whose Application carries `snapshot` as its documents (what the Applicant sent with the Application). */
async function sentOffer(snapshot: unknown[] = [], index = 1) {
  await db.query(`INSERT INTO job_postings (id,title,department,description,requirements,employment_type,location,required_documents,screening_criteria,status)
    VALUES ($1,'Cashier','Retail','','','Full time','Cainta branch','[]','[]','open')`, [`posting-${index}`]);
  await db.query(`INSERT INTO applicant_profiles VALUES ($1,'Live profile name',$2)`, [`person-${index}`, `person${index}@example.test`]);
  const applicationId = (await db.query<{ id: number }>(`INSERT INTO applications (applicant_id,job_posting_id,reference_number,status,profile_snapshot,documents_snapshot,consented_at)
    VALUES ($1,$2,$3,'Offer',$4::jsonb,$5::jsonb,now()) RETURNING id`, [`person-${index}`, `posting-${index}`, `REF-${index}`, JSON.stringify({ fullName: `Applicant ${index}` }), JSON.stringify(snapshot)])).rows[0].id;
  await db.query(`INSERT INTO hrms_application_stage_history (application_id, stage, reached_at) VALUES ($1, 'Offer', now() - interval '20 days')`, [applicationId]);
  const id = await offers().create(applicationId, terms);
  await offers().send(id, "2099-10-29");
  return { id, applicationId, applicant: `person-${index}` };
}
const upload = (offerId: number, applicant: string, type: "nbi" | "sss", fileId: string, fileName = `${fileId}.pdf`) =>
  careersOffersFor(db).uploadDocument(offerId, applicant, { type, fileId, fileName });
const ask = (over: Partial<ReplacementInput> = {}): ReplacementInput =>
  ({ type: "nbi", reason: "unreadable", dueDate: addDays(today(), 5), message: MESSAGE, emailApplicant: true, ...over });
const requests = async () => (await db.query<{ status: string; reason: string }>(`SELECT status, reason FROM hrms_document_replacement_requests ORDER BY id`)).rows;
const history = async () => (await db.query<{ file_ref: string; file_name: string | null; source: string }>(`SELECT file_ref, file_name, source FROM hrms_document_file_history ORDER BY id`)).rows;
const outbox = async () => (await db.query<{ payload: Record<string, any> }>(`SELECT payload FROM hrms_audit_outbox ORDER BY id`)).rows.map((row) => row.payload); // eslint-disable-line @typescript-eslint/no-explicit-any
const emails = async () => (await db.query<{ id: string; payload: Record<string, string> }>(`SELECT id, payload FROM hrms_offer_emails WHERE id LIKE 'offer.replace:%'`)).rows;

it("asks for a new file with a reason, due date and message, keeps the current file and emails the applicant", async () => {
  const { id, applicant } = await sentOffer();
  await upload(id, applicant, "nbi", "file-old");
  await offers().requestReplacement(id, ask());
  const checklist = await offers().documents(id);
  expect(checklist.items.find((item) => item.type === "nbi")).toMatchObject({ status: "Submitted", file: { name: "file-old.pdf" } });
  expect(checklist.replacements).toMatchObject([{ type: "nbi", reason: "unreadable", message: MESSAGE, dueDate: addDays(today(), 5), status: "open", requestedBy: "Ada Okafor" }]);
  const [email] = await emails();
  expect(email.payload).toMatchObject({ to: "person1@example.test", app: "careers" });
  expect(email.payload.body).toContain("Unreadable");
  expect(email.payload.body).toContain(MESSAGE);
  expect((await db.query(`SELECT kind FROM hrms_offer_activity WHERE kind = 'replacement-requested'`)).rows).toHaveLength(1);
});

it("sends no email when HR turns it off, and writes the free text for Other", async () => {
  const { id, applicant } = await sentOffer();
  await upload(id, applicant, "nbi", "file-old");
  await offers().requestReplacement(id, ask({ reason: "other", reasonDetail: "  Scan shows   another person ", emailApplicant: false }));
  expect(await emails()).toHaveLength(0);
  expect((await offers().documents(id)).replacements[0]).toMatchObject({ reason: "other", reasonDetail: "Scan shows another person" });
});

it("keeps ids and fixed vocabulary only in the audit event", async () => {
  const { id, applicant } = await sentOffer();
  await upload(id, applicant, "nbi", "file-secret-name");
  await offers().requestReplacement(id, ask({ reason: "other", reasonDetail: REASON_TEXT }));
  const [event] = (await outbox()).filter((payload) => payload.action === "offer.document_replacement_requested");
  expect(event).toMatchObject({ source: "HRMS", module: "Recruitment and Hiring", target: { type: "offer", id: String(id) },
    metadata: { offer_id: id, document_type: "nbi", reason: "other", applicant_emailed: true } });
  const text = JSON.stringify(event);
  for (const secret of [REASON_TEXT, MESSAGE, "file-secret-name", "person1@example.test", "Applicant 1"]) expect(text).not.toContain(secret);
});

it("allows one open request per document and refuses a document that is not Submitted", async () => {
  const { id, applicant } = await sentOffer();
  await upload(id, applicant, "nbi", "file-old");
  await offers().requestReplacement(id, ask());
  await expect(offers().requestReplacement(id, ask({ reason: "expired" }))).rejects.toMatchObject({ reason: "conflict" });
  await expect(offers().requestReplacement(id, ask({ type: "sss" }))).rejects.toMatchObject({ reason: "conflict" });
  expect(await requests()).toHaveLength(1);
});

it("cancels a request and leaves the file as it was; cancelling twice is a conflict; a new request can follow", async () => {
  const { id, applicant } = await sentOffer();
  await upload(id, applicant, "nbi", "file-old");
  await offers().requestReplacement(id, ask());
  const [request] = (await offers().documents(id)).replacements;
  await offers().cancelReplacement(id, request.id);
  expect(await requests()).toEqual([{ status: "cancelled", reason: "unreadable" }]);
  expect((await offers().documents(id)).items.find((item) => item.type === "nbi")?.status).toBe("Submitted");
  await expect(offers().cancelReplacement(id, request.id)).rejects.toMatchObject({ reason: "conflict" });
  await offers().requestReplacement(id, ask({ reason: "expired" }));
  expect((await requests()).map((row) => row.status)).toEqual(["cancelled", "open"]);
  expect((await outbox()).map((payload) => payload.action)).toContain("offer.document_replacement_cancelled");
});

it("resubmission makes the new file current, keeps the old one as staff-only history and shows Resubmitted", async () => {
  const { id, applicant } = await sentOffer();
  await upload(id, applicant, "nbi", "file-old");
  await offers().requestReplacement(id, ask());
  await upload(id, applicant, "nbi", "file-new");
  const checklist = await offers().documents(id);
  expect(checklist.items.find((item) => item.type === "nbi")).toMatchObject({ status: "Submitted", file: { name: "file-new.pdf" } });
  expect(checklist.replacements[0]).toMatchObject({ status: "resubmitted", resolvedBy: "Applicant 1" });
  expect(checklist.replacements[0].resolvedAt).toBeInstanceOf(Date);
  expect(checklist.history).toMatchObject([{ type: "nbi", fileName: "file-old.pdf", source: "upload" }]);
  expect(await history()).toEqual([{ file_ref: "file-old", file_name: "file-old.pdf", source: "upload" }]);
  // The Applicant's endpoints never return the history.
  expect(JSON.stringify(await careersOffersFor(db).readDetails(id, applicant))).not.toContain("file-old");
});

it("keeps the file that came with the Application when it is replaced", async () => {
  const { id, applicant } = await sentOffer([{ id: 41, name: "NBI-clearance.pdf", requiredFor: "NBI clearance" }], 2);
  expect((await offers().documents(id)).items.find((item) => item.type === "nbi")).toMatchObject({ source: "application" });
  await offers().requestReplacement(id, ask({ reason: "expired" }));
  await upload(id, applicant, "nbi", "file-new");
  expect(await history()).toEqual([{ file_ref: "41", file_name: "NBI-clearance.pdf", source: "application" }]);
});

it("a repeated upload with no open request adds no history", async () => {
  const { id, applicant } = await sentOffer();
  await upload(id, applicant, "nbi", "file-one");
  await upload(id, applicant, "nbi", "file-two");
  expect(await history()).toHaveLength(0);
});

it("flags an overdue request only: the Offer stays as it is and the new file is still accepted", async () => {
  const { id, applicant } = await sentOffer();
  await upload(id, applicant, "nbi", "file-old");
  await offers().requestReplacement(id, ask());
  await db.query(`UPDATE hrms_document_replacement_requests SET due_date = $1`, [addDays(today(), -3)]);
  const checklist = await offers().documents(id);
  expect(isReplacementOverdue(checklist.replacements[0], today())).toBe(true);
  expect(isReplacementOverdue({ status: "open", dueDate: today() }, today())).toBe(false);
  expect(isReplacementOverdue({ status: "cancelled", dueDate: addDays(today(), -3) }, today())).toBe(false);
  expect((await db.query(`SELECT forfeited_at FROM hrms_offers WHERE id = $1`, [id])).rows[0]).toEqual({ forfeited_at: null });
  await upload(id, applicant, "nbi", "file-new");
  expect((await requests())[0].status).toBe("resubmitted");
});

it("refuses a bad request: reason, Other without text, past date, control characters and an over-long message", async () => {
  const { id, applicant } = await sentOffer();
  await upload(id, applicant, "nbi", "file-old");
  const bad: Partial<ReplacementInput>[] = [{ reason: "bored" as never }, { reason: "other" }, { reason: "other", reasonDetail: "  " }, { reason: "other", reasonDetail: "x".repeat(201) },
    { dueDate: addDays(today(), -1) }, { dueDate: "soon" }, { message: "bad\u0007text" }, { message: "x".repeat(501) }, { type: "passport" as never }, { emailApplicant: undefined }];
  for (const over of bad) await expect(offers().requestReplacement(id, ask(over))).rejects.toMatchObject({ reason: "validation" });
  expect(await requests()).toHaveLength(0);
});

it("refuses once the Application is Hired, the Offer is forfeited or declined, and without the Module", async () => {
  const hired = await sentOffer([], 1);
  await upload(hired.id, hired.applicant, "nbi", "file-old");
  await db.query(`UPDATE applications SET status = 'Hired' WHERE id = $1`, [hired.applicationId]);
  await expect(offers().requestReplacement(hired.id, ask())).rejects.toMatchObject({ reason: "conflict" });
  const forfeited = await sentOffer([], 2);
  await upload(forfeited.id, forfeited.applicant, "nbi", "file-old");
  await db.query(`UPDATE hrms_offers SET forfeited_at = now() WHERE id = $1`, [forfeited.id]);
  await expect(offers().requestReplacement(forfeited.id, ask())).rejects.toMatchObject({ reason: "conflict" });
  const declined = await sentOffer([], 3);
  await upload(declined.id, declined.applicant, "nbi", "file-old");
  await offers().recordReply(declined.id, { answer: "Declined", repliedAt: new Date().toISOString(), sendAt: null });
  await expect(offers().requestReplacement(declined.id, ask())).rejects.toMatchObject({ reason: "conflict" });
  const open = await sentOffer([], 4);
  await upload(open.id, open.applicant, "nbi", "file-old");
  const noModule = portal.signIn({ ...staff, username: "bo", email: "bo@example.test" }, ["Applications"]);
  await expect(offers(noModule).requestReplacement(open.id, ask())).rejects.toMatchObject({ reason: "denied" });
  await expect(offers(noModule).cancelReplacement(open.id, 1)).rejects.toMatchObject({ reason: "denied" });
  expect(await requests()).toHaveLength(0);
});
