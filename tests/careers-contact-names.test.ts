import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET as readDetails, POST as details } from "@/app/api/careers/offers/[id]/details/route";
import { employeesFor } from "@/lib/employees";
import { database } from "@/lib/database";
import { careersOffersFor } from "@/lib/careers-offers";
import { DOCUMENT_TYPES } from "@/lib/offer-documents";
import { offersFor, type OfferTerms } from "@/lib/offers";
import { FAKE_PORTAL_URL, FAKE_SECRET, FAKE_SYSTEM, FakePortal, portalFetch } from "./fake-portal";

vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: vi.fn() }));

let db: PGlite;
let portal: FakePortal;
const staff = { name: "Ada Okafor", username: "ada", email: "ada@example.test", role: "HR Officer" };
const terms: OfferTerms = { monthlySalary: 19000, startDate: "2099-11-03", employmentType: "Full-time", workSchedule: { days: [1, 2, 3, 4, 5, 6], start: "06:00", end: "14:00" }, probation: "6 months", reportsTo: "Paolo Garcia" };
const KEY = "careers-key";
const careers = () => careersOffersFor(db);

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
  vi.stubGlobal("fetch", portalFetch(portal));
  vi.stubEnv("PORTAL_URL", FAKE_PORTAL_URL);
  vi.stubEnv("PORTAL_SYSTEM_NAME", FAKE_SYSTEM);
  vi.stubEnv("PORTAL_SYSTEM_SECRET", FAKE_SECRET);
  vi.stubEnv("CAREERS_CALLER_KEY", KEY);
  vi.spyOn(database, "query").mockImplementation((sql, values) => db.query(sql, values));
});

afterEach(async () => {
  if (!db.closed) await db.close();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function seed(index: number) {
  await db.query(`INSERT INTO job_postings
    (id,title,department,description,requirements,employment_type,location,required_documents,screening_criteria,status)
    VALUES ($1,'Cashier','Retail','','','Full time','Cainta branch','[]','[]','open')`, [`posting-${index}`]);
  await db.query(`INSERT INTO applicant_profiles VALUES ($1,'Live profile name',$2)`, [`person-${index}`, `person${index}@example.test`]);
  return (await db.query<{ id: number }>(`INSERT INTO applications
    (applicant_id,job_posting_id,reference_number,status,profile_snapshot,documents_snapshot,consented_at)
    VALUES ($1,$2,$3,'Offer',$4::jsonb,'[]',now()) RETURNING id`,
    [`person-${index}`, `posting-${index}`, `REF-${index}`, JSON.stringify({ fullName: `Applicant ${index}` })])).rows[0].id;
}
/** A Sent Offer for `person-<index>`. */
async function sentOffer(index = 1) {
  const handle = portal.signIn(staff, ["Job Postings", "Applications", "Interviews", "Offers"]);
  const applicationId = await seed(index);
  const id = await offersFor(handle, db, async () => ["Paolo Garcia"]).create(applicationId, terms);
  await offersFor(handle, db, async () => ["Paolo Garcia"]).send(id, "2099-10-29");
  await db.query(`UPDATE hrms_offers SET sent_at = now() - interval '2 days' WHERE id = $1`, [id]);
  return { id, applicationId, applicantId: `person-${index}` };
}
const upload = (type: string) => ({ type: type as never, fileId: `file-${type}`, fileName: `${type}.pdf` });
const post = (id: number, body: unknown) => details(new Request(`https://hrms.test/api/careers/offers/${id}/details`, {
  method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${KEY}` }, body: JSON.stringify(body),
}), { params: Promise.resolve({ id: String(id) }) });
const get = (id: number, applicantId: string) => readDetails(new Request(`https://hrms.test/api/careers/offers/${id}/details?applicantId=${applicantId}`,
  { headers: { authorization: `Bearer ${KEY}` } }), { params: Promise.resolve({ id: String(id) }) });
const read = async (id: number, applicantId: string) => {
  const response = await get(id, applicantId);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  return (await response.json()).details.emergencyContact;
};
const stored = async (id: number) => (await db.query<{ contact: Record<string, unknown> }>(`SELECT applicant_details->'emergencyContact' AS contact FROM hrms_offers WHERE id=$1`, [id])).rows[0].contact;

it("saves the three names, and returns them with the composed name", async () => {
  const { id, applicantId } = await sentOffer();
  const contact = { firstName: "Maria", middleName: "Dela Cruz", lastName: "Santos", relationship: "Mother", mobile: "09171234567" };
  expect((await post(id, { applicantId, emergencyContact: contact })).status).toBe(200);
  expect(await read(id, applicantId)).toEqual({ ...contact, name: "Maria Dela Cruz Santos" });
  expect(await stored(id)).toEqual(contact);
});

it("still accepts the old name alone and stores it as the First name", async () => {
  const { id, applicantId } = await sentOffer();
  expect((await post(id, { applicantId, emergencyContact: { name: "Maria Santos", relationship: "Mother", mobile: "09171234567" } })).status).toBe(200);
  expect(await read(id, applicantId)).toEqual({ firstName: "Maria Santos", middleName: null, lastName: null, name: "Maria Santos", relationship: "Mother", mobile: "09171234567" });
  expect(await stored(id)).toMatchObject({ firstName: "Maria Santos", middleName: null, lastName: null });
});

it("lets the three names win when both the names and the old name are sent", async () => {
  const { id, applicantId } = await sentOffer();
  await post(id, { applicantId, emergencyContact: { name: "Old Name", firstName: "Maria", lastName: "Santos" } });
  expect(await read(id, applicantId)).toMatchObject({ firstName: "Maria", middleName: null, lastName: "Santos", name: "Maria Santos" });
});

it("reads a stored answer that only has name as the First name, without rewriting it", async () => {
  const { id, applicantId } = await sentOffer();
  await db.query(`UPDATE hrms_offers SET applicant_details = '{"emergencyContact":{"name":"Marites Torres","relationship":"Mother","mobile":"09181112222"}}' WHERE id=$1`, [id]);
  expect(await read(id, applicantId)).toEqual({ firstName: "Marites Torres", middleName: null, lastName: null, name: "Marites Torres", relationship: "Mother", mobile: "09181112222" });
  expect(await stored(id)).toEqual({ name: "Marites Torres", relationship: "Mother", mobile: "09181112222" });
});

it("answers 400 for names over 200 characters or not text, and returns nulls when nothing is saved", async () => {
  const { id, applicantId } = await sentOffer();
  expect(await read(id, applicantId)).toEqual({ firstName: null, middleName: null, lastName: null, name: null, relationship: null, mobile: null });
  for (const emergencyContact of [{ firstName: "x".repeat(201) }, { middleName: "x".repeat(201) }, { lastName: 5 }, { name: "x".repeat(201) }]) {
    expect((await post(id, { applicantId, emergencyContact })).status).toBe(400);
  }
});

async function hired(emergencyContact: Record<string, unknown>) {
  vi.stubEnv("HRMS_EMPLOYEE_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"));
  const { id, applicantId } = await sentOffer();
  await post(id, { applicantId, emergencyContact });
  await careers().reply(id, applicantId, "Accepted");
  for (const type of DOCUMENT_TYPES) await careers().uploadDocument(id, applicantId, upload(type));
  const manager = portal.signIn({ ...staff, role: "HRMS Manager" }, ["Offers", "Employee Information"]);
  const { employeeId } = await offersFor(manager, db).hire(id);
  const row = (await db.query(`SELECT name, first_name AS "firstName", middle_name AS "middleName", last_name AS "lastName", relationship, mobile FROM hrms_employee_emergency_contacts WHERE employee_id=$1`, [employeeId])).rows[0];
  return { row, record: await employeesFor(manager, db, { viewUrl: async () => "https://files.test/view" }).read(employeeId) };
}

it("hire copies First, Middle and Last name to the Employee record", async () => {
  const { row, record } = await hired({ firstName: "Maria", middleName: "Dela Cruz", lastName: "Santos", relationship: "Mother", mobile: "09171234567" });
  expect(row).toEqual({ name: "Maria Dela Cruz Santos", firstName: "Maria", middleName: "Dela Cruz", lastName: "Santos", relationship: "Mother", mobile: "09171234567" });
  expect(record.emergencyContact).toEqual({ firstName: "Maria", middleName: "Dela Cruz", lastName: "Santos", relationship: "Mother", mobile: "09171234567" });
});

it("hire copies an old name-only answer into First name", async () => {
  const { row } = await hired({ name: "Maria Santos", relationship: "Mother", mobile: "09171234567" });
  expect(row).toMatchObject({ name: "Maria Santos", firstName: "Maria Santos", middleName: null, lastName: null });
});
