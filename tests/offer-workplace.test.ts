import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { offersFor, type OfferTerms } from "@/lib/offers";
import { FAKE_PORTAL_URL, FAKE_SECRET, FAKE_SYSTEM, FakePortal, portalFetch } from "./fake-portal";

let db: PGlite;
let portal: FakePortal;
let handle: string;
const staff = { name: "Ada Okafor", username: "ada", email: "ada@example.test", role: "HR Officer" };
const terms: OfferTerms = { monthlySalary: 19000, startDate: "2099-11-03", employmentType: "Full-time", workSchedule: { days: [1, 2, 3, 4, 5, 6], start: "06:00", end: "14:00" }, probation: "6 months", reportsTo: "Paolo Garcia" };
const names = async (): Promise<string[] | null> => ["Paolo Garcia", "Liza Bautista"];
const offers = (sessionHandle: string | undefined = handle, staffNames = names) => offersFor(sessionHandle, db, staffNames);

beforeEach(async () => {
  db = new PGlite();
  await db.exec(await readFile(new URL("./fixtures/careers-job-postings.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("./fixtures/careers-applications.sql", import.meta.url), "utf8"));
  await db.exec(`CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text NOT NULL, email text NOT NULL UNIQUE)`);
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter((name) => name.endsWith(".sql")).sort()) {
    await db.exec(await readFile(new URL(name, directory), "utf8"));
  }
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
});

async function seed(index: number, status = "Offer") {
  await db.query(`INSERT INTO job_postings
    (id,title,department,description,requirements,employment_type,location,required_documents,screening_criteria,status)
    VALUES ($1,'Cashier','Retail','','','Full time',COALESCE((SELECT name FROM hrms_workplaces ORDER BY id LIMIT 1),'Cainta branch'),'[]','[]','open')`, [`posting-${index}`]);
  await db.query(`UPDATE job_postings SET workplace_id = (SELECT id FROM hrms_workplaces ORDER BY id LIMIT 1) WHERE id = $1`, [`posting-${index}`]);
  await db.query(`INSERT INTO applicant_profiles VALUES ($1,'Live profile name',$2)`, [`person-${index}`, `person${index}@example.test`]);
  return (await db.query<{ id: number }>(`INSERT INTO applications
    (applicant_id,job_posting_id,reference_number,status,profile_snapshot,documents_snapshot,consented_at)
    VALUES ($1,$2,$3,$4,$5::jsonb,'[]',now()) RETURNING id`,
    [`person-${index}`, `posting-${index}`, `REF-${index}`, status, JSON.stringify({ fullName: `Applicant ${index}` })])).rows[0].id;
}

const DUE = "2099-10-25";
const justNow = () => new Date(Date.now() - 1000).toISOString();

/** An Accepted Offer with all seven documents Submitted, ready to hire. `schedule` null makes it an old text-only Offer. */
async function acceptedOffer(index = 1, schedule: "structured" | "text-only" = "structured") {
  const applicationId = await seed(index);
  const id = await offers().create(applicationId, terms);
  await offers().send(id, "2099-10-29");
  await db.query(`UPDATE hrms_offers SET sent_at = now() - interval '2 days' WHERE id = $1`, [id]);
  if (schedule === "text-only") {
    await db.query(`UPDATE hrms_offers SET work_days = NULL, shift_start = NULL, shift_end = NULL, schedule = 'Mon-Sat, 6 AM-2 PM' WHERE id = $1`, [id]);
  }
  await db.query(`UPDATE applications SET documents_snapshot = $1::jsonb WHERE id = $2`, [JSON.stringify([
    { id: 11, name: "resume.pdf", requiredFor: "Resume or CV" }, { id: 12, name: "id.png", requiredFor: "Valid government ID" },
  ]), applicationId]);
  await offers().recordReply(id, { answer: "Accepted", repliedAt: justNow(), sendAt: null });
  const missing = ["nbi", "health", "sss", "philhealth", "pagibig"];
  await offers().requestDocuments(id, { types: missing, dueDate: DUE } as never);
  for (const type of missing) {
    await db.query(`UPDATE hrms_offer_documents SET status = 'Submitted', file_id = $3, file_name = $3 || '.pdf' WHERE offer_id = $1 AND document_type = $2`, [id, type, `file-${type}`]);
  }
  return { id, applicationId };
}


it("a Draft Offer starts at the posting's workplace and hiring copies it to the Employee", async () => {
  await db.exec(`INSERT INTO hrms_workplaces (name,source,pos_branch_id,pos_branch_type) VALUES ('Cainta Branch','pos',2,'Store')`);
  const { id } = await acceptedOffer();
  expect((await db.query(`SELECT workplace_id FROM hrms_offers WHERE id = $1`, [id])).rows).toEqual([{ workplace_id: 1 }]);
  const { employeeId } = await offers().hire(id);
  expect((await db.query(`SELECT workplace_id, branch FROM hrms_employees WHERE id = $1`, [employeeId])).rows).toEqual([{ workplace_id: 1, branch: "Cainta Branch" }]);
});

it("a posting with no workplace yet still hires, with the workplace left empty", async () => {
  const { id } = await acceptedOffer();
  const { employeeId } = await offers().hire(id);
  expect((await db.query(`SELECT workplace_id, branch FROM hrms_employees WHERE id = $1`, [employeeId])).rows).toEqual([{ workplace_id: null, branch: "Cainta branch" }]);
});
