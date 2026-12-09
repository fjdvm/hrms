import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { applicationsFor } from "@/lib/applications";
import { FAKE_PORTAL_URL, FAKE_SECRET, FAKE_SYSTEM, FakePortal, portalFetch } from "./fake-portal";

let db: PGlite;
let handle: string;

beforeEach(async () => {
  db = new PGlite();
  await db.exec(await readFile(new URL("./fixtures/careers-job-postings.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("./fixtures/careers-applications.sql", import.meta.url), "utf8"));
  await db.exec(`CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text NOT NULL, email text NOT NULL UNIQUE)`);
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter((name) => name.endsWith(".sql")).sort()) await db.exec(await readFile(new URL(name, directory), "utf8"));
  await db.exec(`CREATE SCHEMA neon_auth; CREATE TABLE neon_auth."user" (id text PRIMARY KEY);`);
  const portal = new FakePortal();
  portal.directory = [{ id: "bea", username: "bea", name: "Bea Santos", modules: ["Interviews"] }, { id: "cy", username: "cy", name: "Cy Reyes", modules: ["Interviews"] }];
  handle = portal.signIn({ name: "Ada Okafor", username: "ada", email: "ada@example.test", role: "HR Officer" }, ["Applications", "Interviews"]);
  vi.stubGlobal("fetch", portalFetch(portal));
  vi.stubEnv("PORTAL_URL", FAKE_PORTAL_URL);
  vi.stubEnv("PORTAL_SYSTEM_NAME", FAKE_SYSTEM);
  vi.stubEnv("PORTAL_SYSTEM_SECRET", FAKE_SECRET);
  vi.stubEnv("HRMS_DEV_BYPASS", "");
});
afterEach(async () => { await db.close(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

async function applicant(index: number) {
  await db.query(`INSERT INTO job_postings (id,title,department,description,requirements,employment_type,location,required_documents,screening_criteria,status)
    VALUES ($1,'Cashier','Retail','','','Full time','Manila','[]','[]','open')`, [`posting-${index}`]);
  await db.query(`INSERT INTO applicant_profiles VALUES ($1,'Name',$2)`, [`person-${index}`, `p${index}@example.test`]);
  return (await db.query<{ id: number }>(`INSERT INTO applications (applicant_id,job_posting_id,reference_number,status,profile_snapshot,documents_snapshot,consented_at)
    VALUES ($1,$2,$3,'Interview',$4::jsonb,'[]',now()) RETURNING id`, [`person-${index}`, `posting-${index}`, `REF-${index}`, JSON.stringify({ fullName: `Applicant ${index}` })])).rows[0].id;
}
const slot = (day: string, hour: number, interviewerId = "bea", interviewerName = "Bea Santos") => ({
  startsAt: `${day}T${String(hour).padStart(2, "0")}:00:00+08:00`, endsAt: `${day}T${String(hour).padStart(2, "0")}:45:00+08:00`,
  type: "Online" as const, interviewerId, interviewerName, meetingLink: "https://meet.google.com/test" });

it("refuses a fourth Interview for an Interviewer on the same Manila day, and counts nothing on other days or for other people", async () => {
  const applications = applicationsFor(handle, db);
  const ids = [await applicant(1), await applicant(2), await applicant(3), await applicant(4)];
  for (const [index, hour] of [9, 11, 13].entries()) await applications.scheduleInterview(ids[index], "Interview", slot("2099-11-03", hour));
  expect(await applications.interviewerLoads("2099-11-03")).toEqual({ bea: 3 });
  await expect(applications.scheduleInterview(ids[3], "Interview", slot("2099-11-03", 15))).rejects.toMatchObject({ reason: "validation", detail: expect.stringContaining("already has 3 interviews") });
  await applications.scheduleInterview(ids[3], "Interview", slot("2099-11-03", 15, "cy", "Cy Reyes"));
  await applications.scheduleInterview(await applicant(5), "Interview", slot("2099-11-04", 9));
  expect(await applications.interviewerLoads("2099-11-03")).toEqual({ bea: 3, cy: 1 });
  expect(await applications.interviewerLoads("not a date")).toEqual({});
});

it("lets an Interview be moved within its own full day", async () => {
  const applications = applicationsFor(handle, db);
  const ids = [await applicant(1), await applicant(2), await applicant(3)];
  for (const [index, hour] of [9, 11, 13].entries()) await applications.scheduleInterview(ids[index], "Interview", slot("2099-11-03", hour));
  const booked = (await applications.readProfile(ids[2])).interviews[0];
  await applications.rescheduleInterview(ids[2], booked.id, slot("2099-11-03", 16));
  expect(await applications.interviewerLoads("2099-11-03", booked.id)).toEqual({ bea: 2 });
});
