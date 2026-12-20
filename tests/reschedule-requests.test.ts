import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, expect, it } from "vitest";
import { readRescheduleRequests, recordRescheduleRequest, RescheduleError } from "@/lib/reschedule-requests";

let db: PGlite;
const NOW = new Date("2099-01-01T00:00:00Z");
const REF = "BR-20990101-ABCD1234";
const input = (over: Record<string, unknown> = {}) => ({ applicantId: "person-1", referenceNumber: REF, preferredAt: "2099-01-05T02:00:00Z", note: "Class that morning", ...over });
const ask = (over: Record<string, unknown> = {}) => recordRescheduleRequest(db as never, input(over), NOW);
const refusal = async (promise: Promise<unknown>) => promise.then(() => "none", (error) => (error instanceof RescheduleError ? error.reason : "other"));

beforeEach(async () => {
  db = new PGlite();
  await db.exec(await readFile(new URL("./fixtures/careers-job-postings.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("./fixtures/careers-applications.sql", import.meta.url), "utf8"));
  await db.exec(`CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text NOT NULL, email text NOT NULL UNIQUE)`);
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter((name) => name.endsWith(".sql")).sort()) await db.exec(await readFile(new URL(name, directory), "utf8"));
  await db.exec(`CREATE SCHEMA neon_auth; CREATE TABLE neon_auth."user" (id text PRIMARY KEY);`);
  await db.query(`INSERT INTO job_postings (id,title,department,description,requirements,employment_type,location,required_documents,screening_criteria,status)
    VALUES ('p1','Cashier','Retail','','','Full time','Cainta','[]','[]','open')`);
  await db.query(`INSERT INTO applications (applicant_id,job_posting_id,reference_number,status,profile_snapshot,documents_snapshot,consented_at)
    VALUES ('person-1','p1',$1,'Interview','{"fullName":"Layla Cruz"}'::jsonb,'[]',now())`, [REF]);
});
afterEach(async () => { if (!db.closed) await db.close(); });

const schedule = (startsAt = "2099-01-05T01:00:00Z", endsAt = "2099-01-05T02:00:00Z") => db.query(
  `INSERT INTO hrms_application_interviews (application_id, starts_at, ends_at, type, interviewer_name, location) SELECT id, $1, $2, 'Online', 'Paolo', 'Meet' FROM applications`, [startsAt, endsAt]);

it("records the request and tells Staff once", async () => {
  await schedule();
  await ask();
  const requests = await readRescheduleRequests(db as never, 1);
  expect(requests).toHaveLength(1);
  expect(requests[0].note).toBe("Class that morning");
  const notices = (await db.query<{ payload: { type: string; link: string } }>(`SELECT payload FROM hrms_staff_notifications WHERE id LIKE 'application.reschedule:%'`)).rows;
  expect(notices).toHaveLength(1);
  expect(notices[0].payload).toMatchObject({ type: "application.reschedule", link: "/applicants/1" });
});

it("allows one request per interview", async () => {
  await schedule();
  await ask();
  expect(await refusal(ask())).toBe("already-asked");
});

it("refuses inside 24 hours of the interview", async () => {
  await schedule("2099-01-01T10:00:00Z", "2099-01-01T11:00:00Z");
  expect(await refusal(ask())).toBe("too-late");
});

it("refuses a time that has passed, a missing interview, and another applicant's application", async () => {
  expect(await refusal(ask())).toBe("not-scheduled");
  await schedule();
  expect(await refusal(ask({ preferredAt: "2098-12-31T00:00:00Z" }))).toBe("past-time");
  expect(await refusal(ask({ applicantId: "someone-else" }))).toBe("not-found");
});

it("refuses malformed input", async () => {
  expect(await refusal(ask({ referenceNumber: "REF-1" }))).toBe("validation");
  expect(await refusal(ask({ note: "x".repeat(501) }))).toBe("validation");
  expect(await refusal(ask({ preferredAt: "soon" }))).toBe("validation");
});

it("reads as no requests when the table is missing", async () => {
  await db.exec("DROP TABLE hrms_reschedule_requests");
  expect(await readRescheduleRequests(db as never, 1)).toEqual([]);
});
