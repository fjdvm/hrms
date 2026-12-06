import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { careersOffersFor } from "@/lib/careers-offers";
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
const history = async () => (await db.query<{ file_ref: string; file_name: string | null; source: string }>(`SELECT file_ref, file_name, source FROM hrms_document_file_history ORDER BY id`)).rows;
const outbox = async () => (await db.query<{ payload: Record<string, any> }>(`SELECT payload FROM hrms_audit_outbox ORDER BY id`)).rows.map((row) => row.payload); // eslint-disable-line @typescript-eslint/no-explicit-any

const replaced = async () => (await outbox()).filter((payload) => payload.action === "offer.document_resubmitted");
const notices = async () => (await db.query(`SELECT 1 FROM hrms_staff_notifications`)).rows.length;

it("keeps the replaced file as staff-only history, with who replaced it, and the new file becomes current", async () => {
  const { id, applicant } = await sentOffer();
  await upload(id, applicant, "nbi", "file-old");
  await upload(id, applicant, "nbi", "file-new");
  const checklist = await offers().documents(id);
  expect(checklist.items.find((item) => item.type === "nbi")).toMatchObject({ status: "Submitted", file: { name: "file-new.pdf" } });
  expect(checklist.history).toMatchObject([{ type: "nbi", fileName: "file-old.pdf", source: "upload", replacedBy: "applicant" }]);
  expect(checklist.history[0].replacedAt).toBeInstanceOf(Date);
  expect(await history()).toEqual([{ file_ref: "file-old", file_name: "file-old.pdf", source: "upload" }]);
  expect((await db.query(`SELECT detail FROM hrms_offer_activity WHERE kind = 'document-replaced'`)).rows).toEqual([{ detail: "NBI clearance" }]);
  expect(JSON.stringify(await careersOffersFor(db).readDetails(id, applicant))).not.toContain("file-old");
});

it("queues one audit event with ids only, as the Applicant", async () => {
  const { id, applicant } = await sentOffer();
  await upload(id, applicant, "nbi", "file-secret-name");
  expect(await replaced()).toHaveLength(0);
  await upload(id, applicant, "nbi", "file-new");
  const [event] = await replaced();
  expect(event).toMatchObject({ source: "HRMS", module: "Recruitment and Hiring", actor: { type: "applicant", id: applicant, display_name: "Applicant" },
    target: { type: "offer", id: String(id) }, metadata: { offer_id: id, document_type: "nbi", answered_request: false } });
  const text = JSON.stringify(event);
  for (const secret of ["file-secret-name", "file-new", "person1@example.test", "Applicant 1"]) expect(text).not.toContain(secret);
});

it("says whether the replacement answered a request for a new file", async () => {
  const { id, applicant } = await sentOffer();
  await upload(id, applicant, "nbi", "file-old");
  await offers().requestReplacement(id, { type: "nbi", reason: "expired", dueDate: addDays(today(), 3), emailApplicant: false });
  await upload(id, applicant, "nbi", "file-new");
  expect((await replaced())[0].metadata.answered_request).toBe(true);
  expect((await db.query(`SELECT kind FROM hrms_offer_activity WHERE kind IN ('replacement-resubmitted', 'document-replaced')`)).rows).toEqual([{ kind: "replacement-resubmitted" }]);
});

it("changes nothing when the same file is sent again", async () => {
  const { id, applicant } = await sentOffer();
  await upload(id, applicant, "nbi", "file-old");
  await upload(id, applicant, "nbi", "file-new");
  const before = { history: await history(), events: await replaced(), notices: await notices() };
  expect(await upload(id, applicant, "nbi", "file-new")).toEqual({ submitted: 1, total: 7 });
  expect({ history: await history(), events: await replaced(), notices: await notices() }).toEqual(before);
  expect(before.history).toHaveLength(1);
});

it("keeps the file that came with the Application", async () => {
  const { id, applicant } = await sentOffer([{ id: 41, name: "NBI-clearance.pdf", requiredFor: "NBI clearance" }], 2);
  await upload(id, applicant, "nbi", "file-new");
  expect(await history()).toEqual([{ file_ref: "41", file_name: "NBI-clearance.pdf", source: "application" }]);
  expect((await replaced())[0].metadata.document_type).toBe("nbi");
});

it("refuses a replacement once the Application is closed or the Offer is over, and changes nothing", async () => {
  const cases: [string, (offerId: number, applicationId: number) => Promise<void>, string][] = [
    ["hired", async (_, applicationId) => { await db.query(`UPDATE applications SET status = 'Hired' WHERE id = $1`, [applicationId]); }, "closed"],
    ["rejected", async (_, applicationId) => { await db.query(`UPDATE applications SET status = 'Rejected' WHERE id = $1`, [applicationId]); }, "closed"],
    ["withdrawn", async (_, applicationId) => { await db.query(`UPDATE applications SET status = 'Withdrawn' WHERE id = $1`, [applicationId]); }, "withdrawn"],
    ["forfeited", async (offerId) => { await db.query(`UPDATE hrms_offers SET forfeited_at = now() WHERE id = $1`, [offerId]); }, "forfeited"],
    ["declined", async (offerId) => { await offers().recordReply(offerId, { answer: "Declined", repliedAt: new Date().toISOString(), sendAt: null }); }, "declined"],
  ];
  for (const [index, [name, close, detail]] of cases.entries()) {
    const { id, applicationId, applicant } = await sentOffer([], index + 1);
    await upload(id, applicant, "nbi", `file-old-${name}`);
    await close(id, applicationId);
    await expect(upload(id, applicant, "nbi", `file-new-${name}`)).rejects.toMatchObject({ reason: "conflict", detail });
  }
  expect(await history()).toHaveLength(0);
  expect(await replaced()).toHaveLength(0);
  expect((await db.query<{ file_id: string }>(`SELECT file_id FROM hrms_offer_documents ORDER BY file_id`)).rows.map((row) => row.file_id))
    .toEqual(cases.map(([name]) => `file-old-${name}`).sort());
});

it("refuses another Applicant's Offer as not found", async () => {
  const { id, applicant } = await sentOffer();
  await upload(id, applicant, "nbi", "file-old");
  await expect(upload(id, "person-9", "nbi", "file-new")).rejects.toMatchObject({ reason: "not-found" });
  expect(await history()).toHaveLength(0);
});
