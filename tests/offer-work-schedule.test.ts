import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { deliverOfferEmails } from "@/lib/offer-emails";
import { employeesFor } from "@/lib/employees";
import { OfferError, offersFor, type OfferTerms } from "@/lib/offers";
import { FAKE_PORTAL_URL, FAKE_SECRET, FAKE_SYSTEM, FakePortal, portalFetch } from "./fake-portal";

let db: PGlite;
let portal: FakePortal;
let handle: string;
const staff = { name: "Ada Okafor", username: "ada", email: "ada@example.test", role: "HR Officer" };
const terms: OfferTerms = { monthlySalary: 19000, startDate: "2099-11-03", employmentType: "Full-time", workSchedule: { days: [1, 2, 3, 4, 5, 6], start: "06:00", end: "15:00" }, probation: "6 months", reportsTo: "Paolo Garcia" };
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
    VALUES ($1,'Cashier','Retail','','','Full time','Cainta branch','[]','[]','open')`, [`posting-${index}`]);
  await db.query(`INSERT INTO applicant_profiles VALUES ($1,'Live profile name',$2)`, [`person-${index}`, `person${index}@example.test`]);
  return (await db.query<{ id: number }>(`INSERT INTO applications
    (applicant_id,job_posting_id,reference_number,status,profile_snapshot,documents_snapshot,consented_at)
    VALUES ($1,$2,$3,$4,$5::jsonb,'[]',now()) RETURNING id`,
    [`person-${index}`, `posting-${index}`, `REF-${index}`, status, JSON.stringify({ fullName: `Applicant ${index}` })])).rows[0].id;
}

const stored = async (id: number) => (await db.query<{ schedule: string; days: number[] | null; start: string | null; end: string | null }>(
  `SELECT schedule, work_days AS days, to_char(shift_start, 'HH24:MI') AS start, to_char(shift_end, 'HH24:MI') AS "end" FROM hrms_offers WHERE id = $1`, [id])).rows[0];

it("saves a preset schedule as structured values and as the summary text", async () => {
  const id = await offers().create(await seed(1), terms);
  expect(await stored(id)).toEqual({ schedule: "Mon–Sat · 6:00 AM – 3:00 PM", days: [1, 2, 3, 4, 5, 6], start: "06:00", end: "15:00" });
  const draft = await offers().read(id);
  expect(draft).toMatchObject({ schedule: "Mon–Sat · 6:00 AM – 3:00 PM", workSchedule: { days: [1, 2, 3, 4, 5, 6], start: "06:00", end: "15:00" } });
  expect((await offers().detail(id)).schedule).toBe("Mon–Sat · 6:00 AM – 3:00 PM");
});

it("saves a Custom schedule and rewrites the summary when it is edited", async () => {
  const id = await offers().create(await seed(1), { ...terms, workSchedule: { days: [1, 3, 5], start: "09:30", end: "18:30" } });
  expect((await stored(id)).schedule).toBe("Mon, Wed, Fri · 9:30 AM – 6:30 PM");
  await offers().update(id, { ...terms, workSchedule: { days: [1, 2, 3, 4, 5], start: "08:00", end: "17:00" } });
  expect(await stored(id)).toEqual({ schedule: "Mon–Fri · 8:00 AM – 5:00 PM", days: [1, 2, 3, 4, 5], start: "08:00", end: "17:00" });
});

it("refuses a shift that is not exactly 9 hours, on create and on edit", async () => {
  const id = await offers().create(await seed(1), terms);
  let extra = 10;
  for (const workSchedule of [{ days: [1, 2], start: "09:00", end: "17:00" }, { days: [1, 2], start: "08:00", end: "19:00" }]) {
    await expect(offers().create(await seed(++extra), { ...terms, workSchedule })).rejects.toMatchObject({ reason: "validation" });
    await expect(offers().update(id, { ...terms, workSchedule })).rejects.toMatchObject({ reason: "validation" });
  }
});

it("refuses a night shift, an equal start and end, and no working day, on create and on edit", async () => {
  const id = await offers().create(await seed(1), terms);
  let extra = 1;
  for (const workSchedule of [
    { days: [1, 2], start: "22:00", end: "06:00" }, { days: [1, 2], start: "08:00", end: "08:00" }, { days: [], start: "06:00", end: "15:00" },
  ]) {
    await expect(offers().create(await seed(++extra), { ...terms, workSchedule })).rejects.toMatchObject({ reason: "validation" });
    await expect(offers().update(id, { ...terms, workSchedule })).rejects.toMatchObject({ reason: "validation" });
  }
  expect((await stored(id)).schedule).toBe("Mon–Sat · 6:00 AM – 3:00 PM");
});

it("keeps the database to all-or-none days and times, in order", async () => {
  const id = await offers().create(await seed(1), terms);
  await expect(db.query(`UPDATE hrms_offers SET shift_end = NULL WHERE id = $1`, [id])).rejects.toThrow();
  await expect(db.query(`UPDATE hrms_offers SET shift_start = '15:00' WHERE id = $1`, [id])).rejects.toThrow();
  await expect(db.query(`UPDATE hrms_offers SET work_days = ARRAY[]::smallint[] WHERE id = $1`, [id])).rejects.toThrow();
});

it("shows an Offer that has only old schedule text, still sends it, and asks for the structured values to edit it", async () => {
  const id = await offers().create(await seed(1), terms);
  await db.query(`UPDATE hrms_offers SET work_days = NULL, shift_start = NULL, shift_end = NULL, schedule = 'Mon-Sat, 6 AM-2 PM' WHERE id = $1`, [id]);
  expect(await offers().read(id)).toMatchObject({ schedule: "Mon-Sat, 6 AM-2 PM", workSchedule: null });
  expect((await offers().detail(id)).schedule).toBe("Mon-Sat, 6 AM-2 PM");
  await offers().send(id, "2099-10-29");
  expect((await offers().list("Sent")).rows).toHaveLength(1);
  expect((await stored(id)).schedule).toBe("Mon-Sat, 6 AM-2 PM");
});

it("asks a legacy Draft for the structured schedule before it can be edited", async () => {
  const id = await offers().create(await seed(1), terms);
  await db.query(`UPDATE hrms_offers SET work_days = NULL, shift_start = NULL, shift_end = NULL, schedule = 'Mon-Sat, 6 AM-2 PM' WHERE id = $1`, [id]);
  await expect(offers().update(id, { ...terms, workSchedule: undefined } as unknown as OfferTerms)).rejects.toMatchObject({ reason: "validation" });
  await offers().update(id, terms);
  expect((await stored(id)).schedule).toBe("Mon–Sat · 6:00 AM – 3:00 PM");
});
