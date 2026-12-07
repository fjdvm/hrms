import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { offersFor, type OfferTerms } from "@/lib/offers";
import { PreviousEmployeeError, previousEmployeeFor } from "@/lib/previous-employee";
import { FAKE_PORTAL_URL, FAKE_SECRET, FAKE_SYSTEM, FakePortal, portalFetch } from "./fake-portal";

let db: PGlite;
let portal: FakePortal;
let both: string;
let appsOnly: string;
const staff = { id: "u-bea", name: "Bea Manager", username: "bea", email: "bea@example.test", role: "HRMS Manager" };
const terms: OfferTerms = { monthlySalary: 19000, startDate: "2099-11-03", employmentType: "Full-time", workSchedule: { days: [1, 2, 3, 4, 5, 6], start: "06:00", end: "14:00" }, probation: "6 months", reportsTo: "Paolo Garcia" };
const names = async (): Promise<string[] | null> => ["Paolo Garcia", "Liza Bautista"];
const offers = () => offersFor(both, db, names);
const people = (session = both) => previousEmployeeFor(session, db);

beforeEach(async () => {
  db = new PGlite();
  await db.exec(await readFile(new URL("./fixtures/careers-job-postings.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("./fixtures/careers-applications.sql", import.meta.url), "utf8"));
  await db.exec(`CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text NOT NULL, email text NOT NULL UNIQUE)`);
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter((n) => n.endsWith(".sql")).sort()) await db.exec(await readFile(new URL(name, directory), "utf8"));
  await db.exec(`CREATE SCHEMA neon_auth; CREATE TABLE neon_auth."user" (id text PRIMARY KEY);`);
  portal = new FakePortal();
  both = portal.signIn(staff, ["Job Postings", "Applications", "Interviews", "Offers", "Employee Information"]);
  appsOnly = portal.signIn({ ...staff, id: "u-cy", username: "cy", name: "Cy Reyes" }, ["Applications"]);
  vi.stubGlobal("fetch", portalFetch(portal));
  vi.stubEnv("PORTAL_URL", FAKE_PORTAL_URL);
  vi.stubEnv("PORTAL_SYSTEM_NAME", FAKE_SYSTEM);
  vi.stubEnv("PORTAL_SYSTEM_SECRET", FAKE_SECRET);
  vi.stubEnv("HRMS_DEV_BYPASS", "");
  vi.stubEnv("HRMS_EMPLOYEE_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"));
  vi.stubEnv("API_GATEWAY_URL", "");
  await db.exec(`INSERT INTO job_postings (id,title,department,description,requirements,employment_type,location,required_documents,screening_criteria,status)
    VALUES ('posting-1','Cashier','Retail','','','Full time','Cainta branch','[]','[]','open')`);
});
afterEach(async () => { if (!db.closed) await db.close(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

let counter = 0;
/** A Careers Application at the Offer stage. The insert runs the previous employee check, exactly as in production. */
async function seed(fullName: string) {
  const n = ++counter;
  await db.query(`INSERT INTO applicant_profiles VALUES ($1,$3,$2)`, [`person-${n}`, `p${n}@example.test`, fullName]);
  return (await db.query<{ id: number }>(`INSERT INTO applications (applicant_id,job_posting_id,reference_number,status,profile_snapshot,documents_snapshot,consented_at)
    VALUES ($1,'posting-1',$2,'Offer',$3::jsonb,'[]',now()) RETURNING id`, [`person-${n}`, `REF-${n}`, JSON.stringify({ fullName, phone: "0999 000 1111" })])).rows[0].id;
}
/** A past Employee with a birthday, made from an earlier Application. */
async function formerEmployee(fullName = "Maria Santos", birthday: string | null = "1995-06-15", status = "Resigned") {
  const applicationId = await seed("Earlier Applicant");
  const offerId = await offers().create(applicationId, terms);
  const { rows } = await db.query<{ id: number }>(`INSERT INTO hrms_employees (employee_number,offer_id,application_id,full_name,email,position,branch,start_date,monthly_salary,employment_type,schedule,probation,reports_to,hired_by_name,birthday,status)
    VALUES ('BR-EMP-9001',$1,$2,$3,'old@example.test','Cashier','Cainta','2024-01-06',19000,'Full-time','Mon-Fri','6 months','Liza','Ada',$4,$5) RETURNING id`, [offerId, applicationId, fullName, birthday, status]);
  return rows[0].id;
}
const flagOf = async (applicationId: number) => (await db.query<{ id: number; state: string }>(`SELECT id, state FROM hrms_previous_employee_flags WHERE application_id = $1`, [applicationId])).rows[0];
const withBirthday = (offerId: number, birthday: string | null) => db.query(`UPDATE hrms_offers SET applicant_details = $2::jsonb WHERE id = $1`, [offerId, JSON.stringify(birthday ? { birthday } : {})]);

const DUE = "2099-10-25";
const justNow = () => new Date(Date.now() - 1000).toISOString();
async function toAcceptedOffer(applicationId: number) {
  const id = await offers().create(applicationId, terms);
  await offers().send(id, "2099-10-29");
  await db.query(`UPDATE hrms_offers SET sent_at = now() - interval '2 days' WHERE id = $1`, [id]);
  await db.query(`UPDATE applications SET documents_snapshot = $1::jsonb WHERE id = $2`, [JSON.stringify([{ id: 11, name: "resume.pdf", requiredFor: "Resume or CV" }, { id: 12, name: "id.png", requiredFor: "Valid government ID" }]), applicationId]);
  await offers().recordReply(id, { answer: "Accepted", repliedAt: justNow(), sendAt: null });
  const missing = ["nbi", "health", "sss", "philhealth", "pagibig"];
  await offers().requestDocuments(id, { types: missing, dueDate: DUE } as never);
  for (const type of missing) await db.query(`UPDATE hrms_offer_documents SET status = 'Submitted', file_id = $3, file_name = $3 || '.pdf' WHERE offer_id = $1 AND document_type = $2`, [id, type, `file-${type}`]);
  return id;
}

it("says the birthday matches for an open flag, so the flag is stronger", async () => {
  await formerEmployee();
  const applicationId = await seed("maría SANTOS");
  const offerId = await offers().create(applicationId, terms);
  await withBirthday(offerId, "1995-06-15");
  expect(await people().birthday(applicationId)).toBe("match");
});

it("says the birthday differs, as information, and never blocks the Offer being created, sent or hired", async () => {
  await formerEmployee();
  const applicationId = await seed("Maria Santos");
  const offerId = await toAcceptedOffer(applicationId);
  await withBirthday(offerId, "1990-01-02");
  expect(await people().birthday(applicationId)).toBe("differs");
  const { employeeId } = await offers().hire(offerId);
  expect(employeeId).toBeGreaterThan(0);
});

it("says nothing when no one is flagged, when either birthday is missing, or once the flag is dismissed", async () => {
  await formerEmployee();
  const stranger = await seed("Someone Else");
  const strangerOffer = await offers().create(stranger, terms);
  await withBirthday(strangerOffer, "1995-06-15");
  expect(await people().birthday(stranger)).toBeNull();

  const applicationId = await seed("Maria Santos");
  const offerId = await offers().create(applicationId, terms);
  expect(await people().birthday(applicationId)).toBeNull(); // the applicant has not given a birthday yet
  await withBirthday(offerId, "1995-06-15");
  await db.query(`UPDATE hrms_employees SET birthday = NULL WHERE employee_number = 'BR-EMP-9001'`);
  expect(await people().birthday(applicationId)).toBeNull(); // the former employee has none on record
  await db.query(`UPDATE hrms_employees SET birthday = '1995-06-15' WHERE employee_number = 'BR-EMP-9001'`);
  expect(await people().birthday(applicationId)).toBe("match");
  await people().dismiss(applicationId, (await flagOf(applicationId)).id);
  expect(await people().birthday(applicationId)).toBeNull();
});

it("checks a manually linked flag, and skips a name match HR already confirmed", async () => {
  const former = await formerEmployee("Maria Santos");
  const other = await seed("Totally Different Name");
  const otherOffer = await offers().create(other, terms);
  await withBirthday(otherOffer, "1995-06-15");
  await people().link(other, former);
  expect(await people().birthday(other)).toBe("match");

  const same = await seed("Maria Santos");
  const sameOffer = await offers().create(same, terms);
  await withBirthday(sameOffer, "1995-06-15");
  await people().confirm(same, (await flagOf(same)).id);
  expect(await people().birthday(same)).toBeNull();
});

it("shows the birthday check only to Staff holding both Applications and Employee Information", async () => {
  await formerEmployee();
  const applicationId = await seed("Maria Santos");
  const reason = await people(appsOnly).birthday(applicationId).then(() => "ok", (e) => (e instanceof PreviousEmployeeError ? e.reason : e));
  expect(reason).toBe("denied");
});

it("hires a confirmed previous employee as a NEW record linked to the old one, and leaves the old record untouched", async () => {
  const former = await formerEmployee();
  await db.query(`DELETE FROM hrms_employee_audit`);
  const before = (await db.query(`SELECT * FROM hrms_employees WHERE id = $1`, [former])).rows[0];
  const applicationId = await seed("Maria Santos");
  await people().confirm(applicationId, (await flagOf(applicationId)).id);
  const offerId = await toAcceptedOffer(applicationId);
  const { employeeId } = await offers().hire(offerId);

  expect(employeeId).not.toBe(former);
  expect((await db.query<{ previous: number | null }>(`SELECT previous_employee_id AS previous FROM hrms_employees WHERE id = $1`, [employeeId])).rows[0].previous).toBe(former);
  expect((await db.query(`SELECT * FROM hrms_employees WHERE id = $1`, [former])).rows[0]).toEqual(before);
  expect((await db.query(`SELECT count(*)::int AS n FROM hrms_employee_audit WHERE employee_id = $1`, [former])).rows[0]).toEqual({ n: 0 });
  expect((await db.query(`SELECT count(*)::int AS n FROM hrms_resignations WHERE employee_id = $1`, [former])).rows[0]).toEqual({ n: 0 });
});

it("links nothing for an unflagged hire, an open flag, or a flag HR dismissed", async () => {
  await formerEmployee();
  const plain = await seed("Unflagged Person");
  const open = await seed("Maria Santos");
  const dismissed = await seed("Maria Santos");
  await people().dismiss(dismissed, (await flagOf(dismissed)).id);
  const linked = async (applicationId: number) => {
    const { employeeId } = await offers().hire(await toAcceptedOffer(applicationId));
    return (await db.query<{ previous: number | null }>(`SELECT previous_employee_id AS previous FROM hrms_employees WHERE id = $1`, [employeeId])).rows[0].previous;
  };
  expect(await linked(plain)).toBeNull();
  expect(await linked(open)).toBeNull();
  expect(await linked(dismissed)).toBeNull();
});

it("shows the link on both records to Staff holding Employee Information, and refuses everyone else", async () => {
  const former = await formerEmployee();
  const applicationId = await seed("Maria Santos");
  await people().confirm(applicationId, (await flagOf(applicationId)).id);
  const { employeeId } = await offers().hire(await toAcceptedOffer(applicationId));
  const fresh = await people().rehire(employeeId);
  expect(fresh.previous).toMatchObject({ id: former, employeeNumber: "BR-EMP-9001" });
  expect(fresh.rehired).toEqual([]);
  const old = await people().rehire(former);
  expect(old.previous).toBeNull();
  expect(old.rehired.map((r) => r.id)).toEqual([employeeId]);
  const denied = await people(appsOnly).rehire(former).then(() => "ok", (e) => (e instanceof PreviousEmployeeError ? e.reason : e));
  expect(denied).toBe("denied");
  expect(await people().rehire(-1).then(() => "ok", (e) => (e instanceof PreviousEmployeeError ? e.reason : e))).toBe("validation");
});
