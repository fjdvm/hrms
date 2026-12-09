import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { jobPostingsFor, JobPostingError, jobTemplatesFor } from "@/lib/job-postings";
import { FakePortal, portalFetch, FAKE_PORTAL_URL, FAKE_SECRET, FAKE_SYSTEM } from "./fake-portal";

let db: PGlite;
let portal: FakePortal;
let handle: string;
const staff = { name: "Ada", username: "ada", email: "ada@example.test", role: "HR Officer" };
const rows = async (sql: string) => (await db.query<Record<string, unknown>>(sql)).rows;
const refusal = async (run: Promise<unknown>) => run.then(() => null, (e) => (e as JobPostingError).fieldErrors?.location ?? "other");

beforeEach(async () => {
  db = new PGlite();
  for (const fixture of ["careers-job-postings.sql", "careers-applications.sql"]) await db.exec(await readFile(new URL(`./fixtures/${fixture}`, import.meta.url), "utf8"));
  await db.exec(`CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text, email text)`);
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter(n => n.endsWith(".sql")).sort()) await db.exec(await readFile(new URL(name, directory), "utf8"));
  portal = new FakePortal();
  handle = portal.signIn(staff, ["Job Postings"]);
  vi.stubGlobal("fetch", portalFetch(portal));
  vi.stubEnv("PORTAL_URL", FAKE_PORTAL_URL);
  vi.stubEnv("PORTAL_SYSTEM_NAME", FAKE_SYSTEM);
  vi.stubEnv("PORTAL_SYSTEM_SECRET", FAKE_SECRET);
  vi.stubEnv("HRMS_DEV_BYPASS", "");
  vi.stubEnv("AUDIT_LOGS_URL", "");
  await db.exec(`INSERT INTO hrms_workplaces (name, source, pos_branch_id, pos_branch_type) VALUES ('Antipolo Store Branch','pos',1,'Store');
    INSERT INTO hrms_workplaces (name, source) VALUES ('Main Kitchen','hrms');
    INSERT INTO hrms_workplaces (name, source, is_active) VALUES ('Old Stall','hrms',false)`);
});
afterEach(async () => { await db.close(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("offers only open POS branches, and saves a POS role's branch with its canonical name and id", async () => {
  const postings = jobPostingsFor(handle, db);
  expect(await postings.workplaceNames()).toEqual(["Antipolo Store Branch"]);
  const saved = await postings.saveDraft({ title: "Cashier", location: "  antipolo store BRANCH " });
  expect(saved.location).toBe("Antipolo Store Branch");
  expect(await rows(`SELECT w.name FROM job_postings p JOIN hrms_workplaces w ON w.id = p.workplace_id`)).toEqual([{ name: "Antipolo Store Branch" }]);
});

it("refuses a POS role a place that is not a POS branch, but lets a posting keep the text it already holds", async () => {
  const postings = jobPostingsFor(handle, db);
  for (const title of ["Cashier", " pos  manager ", "General Manager"]) {
    expect(await refusal(postings.saveDraft({ title, location: "Somewhere else" }))).toMatch(/POS branch/);
    expect(await refusal(postings.saveDraft({ title, location: "Main Kitchen" }))).toMatch(/POS branch/);
  }
  const saved = await postings.saveDraft({ title: "Cashier", location: "Antipolo Store Branch" });
  expect(await refusal(postings.editDraft(saved.id, { location: "Main Kitchen" }))).toMatch(/POS branch/);
  await db.exec(`UPDATE job_postings SET location = 'Taytay stall', workplace_id = NULL WHERE id = '${saved.id}'`);
  expect((await postings.editDraft(saved.id, { title: "Cashier", location: "Taytay stall" })).location).toBe("Taytay stall");
});

it("takes any other role's Location as free text, linking it to a workplace only when it names an open one", async () => {
  const postings = jobPostingsFor(handle, db);
  const typed = await postings.saveDraft({ title: "Head Cook", location: "  Commissary, Cainta " });
  expect(typed.location).toBe("Commissary, Cainta");
  expect(await rows(`SELECT workplace_id FROM job_postings WHERE id = '${typed.id}'`)).toEqual([{ workplace_id: null }]);
  const kitchen = await postings.saveDraft({ title: "Baker", location: "main kitchen" });
  expect(kitchen.location).toBe("Main Kitchen");
  expect((await postings.saveDraft({ title: "Baker", location: "Old Stall" })).location).toBe("Old Stall");
  const moved = await postings.editDraft(kitchen.id, { location: "Taytay stall" });
  expect(moved.location).toBe("Taytay stall");
  expect(await rows(`SELECT workplace_id FROM job_postings WHERE id = '${kitchen.id}'`)).toEqual([{ workplace_id: null }]);
});

it("keeps a posting on a workplace that closed, and a draft started from a template picks up its workplace", async () => {
  const postings = jobPostingsFor(handle, db);
  const saved = await postings.saveDraft({ title: "Cashier", location: "Antipolo Store Branch" });
  await db.exec(`UPDATE hrms_workplaces SET is_active = false WHERE name = 'Antipolo Store Branch'`);
  expect((await postings.editDraft(saved.id, { title: "Cashier", location: "Antipolo Store Branch" })).location).toBe("Antipolo Store Branch");
  expect(await rows(`SELECT workplace_id IS NOT NULL AS linked FROM job_postings WHERE id = '${saved.id}'`)).toEqual([{ linked: true }]);
  const template = await jobTemplatesFor(handle, db).create({ title: "Cook", location: "Main Kitchen" });
  const started = await jobTemplatesFor(handle, db).startPosting(template.id);
  expect(await rows(`SELECT workplace_id IS NOT NULL AS linked FROM job_postings WHERE id = '${started.id}'`)).toEqual([{ linked: true }]);
});
