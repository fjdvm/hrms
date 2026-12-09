import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { offersFor, OfferError, type OfferTerms } from "@/lib/offers";
import { FAKE_PORTAL_URL, FAKE_SECRET, FAKE_SYSTEM, FakePortal, portalFetch } from "./fake-portal";

let db: PGlite;
let handle: string;
const staff = { name: "Ada Okafor", username: "ada", email: "ada@example.test", role: "HR Officer" };
const terms: OfferTerms = { monthlySalary: 19000, startDate: "2099-11-03", employmentType: "Full-time", workSchedule: { days: [1, 2, 3, 4, 5, 6], start: "06:00", end: "14:00" }, probation: "6 months", reportsTo: "Paolo Garcia" };
const offers = () => offersFor(handle, db, async () => ["Paolo Garcia"]);
const rows = async (sql: string) => (await db.query<Record<string, unknown>>(sql)).rows;

beforeEach(async () => {
  db = new PGlite();
  await db.exec(await readFile(new URL("./fixtures/careers-job-postings.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("./fixtures/careers-applications.sql", import.meta.url), "utf8"));
  await db.exec(`CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text NOT NULL, email text NOT NULL UNIQUE)`);
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter((n) => n.endsWith(".sql")).sort()) await db.exec(await readFile(new URL(name, directory), "utf8"));
  await db.exec(`CREATE SCHEMA neon_auth; CREATE TABLE neon_auth."user" (id text PRIMARY KEY);`);
  const portal = new FakePortal();
  handle = portal.signIn(staff, ["Job Postings", "Applications", "Interviews", "Offers"]);
  vi.stubGlobal("fetch", portalFetch(portal));
  vi.stubEnv("PORTAL_URL", FAKE_PORTAL_URL);
  vi.stubEnv("PORTAL_SYSTEM_NAME", FAKE_SYSTEM);
  vi.stubEnv("PORTAL_SYSTEM_SECRET", FAKE_SECRET);
  vi.stubEnv("HRMS_DEV_BYPASS", "");
  vi.stubEnv("AUDIT_LOGS_URL", "");
  await db.exec(`INSERT INTO hrms_workplaces (name, source, pos_branch_id, pos_branch_type) VALUES ('Antipolo Store Branch','pos',1,'Store'), ('TriNoma','pos',2,'Store');
    INSERT INTO hrms_workplaces (name, source, is_active) VALUES ('Old Stall','hrms',false)`);
  await db.query(`INSERT INTO job_postings (id,title,department,description,requirements,employment_type,location,required_documents,screening_criteria,status,workplace_id)
    VALUES ('posting-1','Cashier','Retail','','','Full time','Antipolo Store Branch','[]','[]','open',(SELECT id FROM hrms_workplaces WHERE pos_branch_id = 1))`);
  await db.query(`INSERT INTO applicant_profiles VALUES ('person-1','Live profile name','p1@example.test')`);
  await db.query(`INSERT INTO applications (applicant_id,job_posting_id,reference_number,status,profile_snapshot,documents_snapshot,consented_at)
    VALUES ('person-1','posting-1','REF-1','Offer','{"fullName":"Applicant 1"}'::jsonb,'[]',now())`);
});
afterEach(async () => { if (!db.closed) await db.close(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const draft = async () => offers().create((await rows(`SELECT id FROM applications`))[0].id as number, terms);
const placed = async () => rows(`SELECT o.branch, w.name AS workplace FROM hrms_offers o LEFT JOIN hrms_workplaces w ON w.id = o.workplace_id`);
const outbox = async () => (await rows(`SELECT payload FROM hrms_audit_outbox ORDER BY id`)).map((r) => r.payload as { action: string; metadata: Record<string, unknown> });

it("moves a Draft to another open workplace with one audit event that holds ids only", async () => {
  const id = await draft();
  expect(await offers().workplaceNames()).toEqual(["Antipolo Store Branch", "TriNoma"]);
  await offers().update(id, terms, "  trinoma ");
  expect(await placed()).toEqual([{ branch: "TriNoma", workplace: "TriNoma" }]);
  const events = await outbox();
  expect(events).toHaveLength(1);
  expect(events[0]).toMatchObject({ action: "offer.workplace_changed", metadata: { offer_id: id } });
  expect(JSON.stringify(events[0])).not.toContain("TriNoma");
  await offers().update(id, terms, "TriNoma");
  expect(await outbox()).toHaveLength(1);
});

it("refuses a closed or unknown workplace without saving the terms, and locks the workplace once sent", async () => {
  const id = await draft();
  for (const bad of ["Old Stall", "Nowhere"]) {
    await expect(offers().update(id, { ...terms, monthlySalary: 25000 }, bad)).rejects.toMatchObject({ reason: "validation" } satisfies Partial<OfferError>);
  }
  expect(await rows(`SELECT monthly_salary FROM hrms_offers`)).toEqual([{ monthly_salary: 19000 }]);
  await offers().send(id, "2099-10-29");
  await expect(offers().update(id, terms, "TriNoma")).rejects.toMatchObject({ reason: "conflict" });
  expect(await placed()).toEqual([{ branch: "Antipolo Store Branch", workplace: "Antipolo Store Branch" }]);
});
