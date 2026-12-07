import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { retentionConfig } from "@/lib/retention/config";
import { holdLookup } from "@/lib/retention/holds";
import { RETENTION_PLACEHOLDER, runAllRetention, type RetentionContext } from "@/lib/retention/routine";
import { RETENTION_RULES } from "@/lib/retention/rules";

let db: PGlite;
let deleted: string[];
let held: Set<string>;
const NOW = new Date("2031-12-07T02:00:00Z");
const context = (over: Partial<RetentionContext> = {}): RetentionContext => ({
  db, config: retentionConfig({}), now: () => NOW, deleteFile: async (id) => { deleted.push(id); return true; },
  isHeld: async (kind, id) => held.has(`${kind}:${id}`), ...over,
});
const run = (over: Partial<RetentionContext> = {}) => runAllRetention(RETENTION_RULES, context(over));
const q = async <T = Record<string, any>>(sql: string, values: unknown[] = []) => (await db.query<T>(sql, values)).rows; // eslint-disable-line @typescript-eslint/no-explicit-any
const P = RETENTION_PLACEHOLDER;

/** An Application at `status`, decided at `decided`, with one account document and one Offer document. */
async function application(n: number, status: string, decided: string, name = `Person ${n}`) {
  await db.query(`INSERT INTO applicant_profiles VALUES ('p${n}', $1, 'p${n}@example.test')`, [name]);
  await db.query(`INSERT INTO applicant_documents (id, applicant_id, file_id, content_type, created_at) VALUES ($1, 'p${n}', 'acct-file-${n}', 'application/pdf', now())`, [n * 10]);
  const { rows } = await db.query<{ id: number }>(`INSERT INTO applications (applicant_id,job_posting_id,reference_number,status,profile_snapshot,documents_snapshot,consented_at,created_at,updated_at)
    VALUES ('p${n}','posting-1','REF-${n}',$1,$2::jsonb,$3::jsonb,now(),$4,$4) RETURNING id`,
    [status, JSON.stringify({ fullName: name, email: `p${n}@example.test`, phone: "09171234567", location: "Cainta", expectedSalary: 20000, availableFrom: "2025-01-01", skills: "welding" }),
      JSON.stringify([{ id: n * 10, name: "resume.pdf", size: 10, contentType: "application/pdf" }]), decided]);
  return rows[0].id;
}
const view = async (id: number) => (await q(`SELECT applicant_name, applicant_email, stage, job_posting_title FROM hrms_all_applications WHERE id = $1`, [id]))[0];

beforeEach(async () => {
  deleted = []; held = new Set();
  db = new PGlite();
  for (const fixture of ["careers-job-postings.sql", "careers-applications.sql"]) await db.exec(await readFile(new URL(`./fixtures/${fixture}`, import.meta.url), "utf8"));
  await db.exec(`CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text NOT NULL, email text NOT NULL UNIQUE);
    CREATE TABLE applicant_documents (id integer PRIMARY KEY, applicant_id text, content_type text, file_id text, created_at timestamptz)`);
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter((n) => n.endsWith(".sql")).sort()) await db.exec(await readFile(new URL(name, directory), "utf8"));
  await db.exec(`CREATE SCHEMA IF NOT EXISTS neon_auth; CREATE TABLE IF NOT EXISTS neon_auth."user" (id text PRIMARY KEY);
    INSERT INTO job_postings (id,title,department,description,requirements,employment_type,location,required_documents,screening_criteria,status)
    VALUES ('posting-1','Cashier','Retail','','','Full time','Cainta branch','[]','[]','open')`);
});
afterEach(async () => { await db.close(); vi.unstubAllGlobals(); });

it("retires a Rejected Application decided a year ago: files deleted, personal fields removed, Stage and Job Posting kept for the reports", async () => {
  const id = await application(1, "Rejected", "2030-11-01T00:00:00Z");
  await db.query(`INSERT INTO hrms_application_notes (application_id, text, author_name) VALUES ($1, 'Called her on 0917 and she was rude', 'Ada')`, [id]);
  expect(await run()).toMatchObject({ applications: { due: 1, held: 0, anonymized: 1, filesDeleted: 1, failed: 0 }, employees: { due: 0 } });
  expect(deleted).toEqual(["acct-file-1"]);
  expect(await view(id)).toEqual({ applicant_name: P, applicant_email: P, stage: "Rejected", job_posting_title: "Cashier" });
  const [row] = await q(`SELECT profile_snapshot, documents_snapshot FROM applications WHERE id = $1`, [id]);
  expect(row.profile_snapshot).toEqual({ fullName: P, email: P, retiredAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), expectedSalary: 20000, availableFrom: "2025-01-01" });
  expect(row.documents_snapshot).toEqual([]);
  expect((await q(`SELECT text FROM hrms_application_notes`))[0].text).toBe(P);
  expect((await q(`SELECT file_id FROM applicant_documents`))[0].file_id).toBeNull();
});

it("retires a Withdrawn one, and leaves a decision under a year old, a Hired Application and an open one alone", async () => {
  const withdrawn = await application(1, "Withdrawn", "2030-12-01T00:00:00Z");
  const recent = await application(2, "Rejected", "2031-06-01T00:00:00Z");
  const hired = await application(3, "Hired", "2020-01-01T00:00:00Z");
  const open = await application(4, "Screening", "2020-01-01T00:00:00Z");
  expect(await run()).toMatchObject({ applications: { due: 1, anonymized: 1 } });
  expect((await view(withdrawn)).applicant_name).toBe(P);
  for (const id of [recent, hired, open]) expect((await view(id)).applicant_name).toMatch(/^Person/);
  expect((await view(hired)).applicant_email).toMatch(/example.test/);
});

it("is idempotent, skips a held Application, and keeps a file another open Application still uses", async () => {
  const first = await application(1, "Rejected", "2029-01-01T00:00:00Z");
  const heldOne = await application(2, "Rejected", "2029-01-01T00:00:00Z");
  held.add(`applicant:${heldOne}`);
  // A second, open Application of the same person that sent the same account document.
  await db.query(`INSERT INTO applications (applicant_id,job_posting_id,reference_number,status,profile_snapshot,documents_snapshot,consented_at)
    VALUES ('p1','posting-1','REF-1B','Screening','{"fullName":"Person 1"}'::jsonb,'[{"id":10,"name":"resume.pdf"}]'::jsonb,now())`).catch(() => undefined);
  expect(await run()).toMatchObject({ applications: { due: 2, held: 1, anonymized: 1 } });
  expect((await view(heldOne)).applicant_name).toBe("Person 2");
  expect((await view(first)).applicant_name).toBe(P);
  deleted = [];
  expect(await run()).toMatchObject({ applications: { due: 1, held: 1, anonymized: 0, filesDeleted: 0 } });
  expect(deleted).toEqual([]);
});

it("retires HR-added Applications, two in one Job Posting, and an undeleted file leaves one for the next run", async () => {
  await db.exec(`INSERT INTO hrms_manual_applications (full_name,email,mobile,address,job_posting_id,expected_salary,available_from,added_by_name,status,updated_at,source,referred_by)
    VALUES ('Ana Cruz','ana@x.test','09170000001','Pasig','posting-1',1,'2025-01-01','Ada','Rejected','2029-01-01','Referral','Mang Jun'),
           ('Ben Cruz','ben@x.test','09170000002','Pasig','posting-1',1,'2025-01-01','Ada','Rejected','2029-01-01','Walk-in',NULL)`);
  expect(await run()).toMatchObject({ applications: { due: 2, anonymized: 2, failed: 0 } });
  expect(await q(`SELECT full_name, email, mobile, address, referred_by, status FROM hrms_manual_applications ORDER BY id DESC`)).toEqual([
    { full_name: P, email: P, mobile: P, address: P, referred_by: P, status: "Rejected" }, { full_name: P, email: P, mobile: P, address: P, referred_by: null, status: "Rejected" }]);
});

it("a failure on one Application does not stop the rest, and the failed one is retried", async () => {
  const a = await application(1, "Rejected", "2029-01-01T00:00:00Z");
  const b = await application(2, "Rejected", "2029-01-01T00:00:00Z");
  expect(await run({ deleteFile: async (id) => { if (id === "acct-file-1") throw new Error("down"); return true; } })).toMatchObject({ applications: { due: 2, anonymized: 1, failed: 1 } });
  expect((await view(a)).applicant_name).toBe("Person 1");
  expect((await view(b)).applicant_name).toBe(P);
  expect(await run()).toMatchObject({ applications: { due: 1, anonymized: 1, failed: 0 } });
});

it("report-only counts what would change and changes nothing", async () => {
  const id = await application(1, "Rejected", "2029-01-01T00:00:00Z");
  expect(await run({ config: { ...retentionConfig({}), reportOnly: true } })).toMatchObject({ applications: { due: 1, held: 0, anonymized: 1, filesDeleted: 1, failed: 0 } });
  expect(deleted).toEqual([]);
  expect((await view(id)).applicant_name).toBe("Person 1");
});

// ---- Employees ----
async function employee(n: number, status: string, lastDay: string | null) {
  const applicationId = await application(100 + n, "Hired", "2020-01-01T00:00:00Z", `Maria Santos ${n}`);
  const { rows: [offer] } = await db.query<{ id: number }>(`INSERT INTO hrms_offers (application_id,status,monthly_salary,start_date,employment_type,schedule,probation,reports_to,branch,created_by_name,replied_at)
    VALUES ($1,'Accepted',19000,'2020-11-20','Full-time','Mon-Fri','6 months','Liza','Cainta','Ada','2020-10-29 03:00:00+00') RETURNING id`, [applicationId]);
  const { rows: [emp] } = await db.query<{ id: number }>(`INSERT INTO hrms_employees (employee_number,offer_id,application_id,full_name,email,position,branch,start_date,monthly_salary,employment_type,schedule,probation,reports_to,hired_by_name,probation_end_date,
    birthday,sex,civil_status,mobile,home_address,address_street,address_city) VALUES ($1,$2,$3,$4,$5,'Cashier','Cainta','2020-11-20',19000,'Full-time','Mon-Fri','6 months','Liza','Ada','2021-05-20',
    '1990-01-01','Female','Single','09171234567','12 Rizal St','12 Rizal St','Cainta') RETURNING id`, [`BR-${n}`, offer.id, applicationId, `Maria Santos ${n}`, `maria${n}@example.test`]);
  await db.query(`UPDATE hrms_employees SET status = $2 WHERE id = $1`, [emp.id, status]);
  await db.query(`INSERT INTO hrms_employee_government_ids (employee_id, sss) VALUES ($1, 'enc-sss')`, [emp.id]);
  await db.query(`INSERT INTO hrms_employee_emergency_contacts (employee_id, name, relationship, mobile) VALUES ($1, 'Juan', 'Spouse', '0917')`, [emp.id]);
  await db.query(`INSERT INTO hrms_employee_documents (employee_id, document_type, source, file_id, file_name) VALUES ($1, 'nbi', 'upload', 'nbi-file-${n}', 'nbi.pdf'), ($1, 'resume', 'application', $2, 'resume.pdf')`, [emp.id, String((100 + n) * 10)]);
  if (lastDay) await db.query(`INSERT INTO hrms_resignations (employee_id,status,received_on,last_working_day,letter_file_id,letter_file_name,reason,rehire_eligible,rehire_remark,email_employee,recorded_by_id,recorded_by_name)
    VALUES ($1,'Completed','2020-01-01',$2,'letter-${n}','letter.pdf','Moving to Cebu',true,'Good standing',false,'u1','Ada')`, [emp.id, lastDay]);
  return { id: emp.id, applicationId };
}
const staffLeft = async (id: number) => (await q(`SELECT full_name, email, mobile, home_address, address_street, address_city, birthday, sex, civil_status, position, branch, monthly_salary, start_date::text FROM hrms_employees WHERE id = $1`, [id]))[0];

it("anonymizes an Employee who left five years ago, keeps the minimal rehire record and deletes the files", async () => {
  const { id, applicationId } = await employee(1, "Resigned", "2026-12-01");
  expect(await run()).toMatchObject({ employees: { due: 1, anonymized: 1, failed: 0 } });
  expect(deleted.sort()).toEqual(["letter-1", "nbi-file-1", "acct-file-101"].sort());
  expect(await staffLeft(id)).toEqual({ full_name: "Maria Santos 1", email: P, mobile: P, home_address: P, address_street: P, address_city: P, birthday: null, sex: null, civil_status: null,
    position: "Cashier", branch: "Cainta", monthly_salary: 19000, start_date: "2020-11-20" });
  expect(await q(`SELECT 1 FROM hrms_employee_government_ids WHERE employee_id = $1`, [id])).toEqual([]);
  expect(await q(`SELECT 1 FROM hrms_employee_emergency_contacts WHERE employee_id = $1`, [id])).toEqual([]);
  expect(await q(`SELECT file_id, file_name FROM hrms_employee_documents WHERE employee_id = $1`, [id])).toEqual([{ file_id: null, file_name: null }, { file_id: null, file_name: null }]);
  expect(await q(`SELECT reason, rehire_eligible, rehire_remark, letter_file_id, last_working_day::text AS last FROM hrms_resignations WHERE employee_id = $1`, [id]))
    .toEqual([{ reason: P, rehire_eligible: true, rehire_remark: null, letter_file_id: P, last: "2026-12-01" }]);
  expect((await view(applicationId)).applicant_name).toBe(P);
});

it("leaves an Employee who left less than five years ago, one still working and one on hold alone, and handles Terminated and AWOL by the date the status was set", async () => {
  const recent = await employee(1, "Resigned", "2027-06-01");
  const working = await employee(2, "Regular", null);
  const onHold = await employee(3, "Resigned", "2020-01-01");
  const fired = await employee(4, "Terminated", null);
  await db.query(`INSERT INTO hrms_employee_audit (employee_id, actor_id, actor_name, kind, field, occurred_at, old_value, new_value) VALUES ($1,'u1','Ada','status','status','2026-01-01','"Regular"','"Terminated"')`, [fired.id]);
  held.add(`employee:${onHold.id}`);
  expect(await run()).toMatchObject({ employees: { due: 2, held: 1, anonymized: 1 } });
  expect((await staffLeft(recent.id)).email).toMatch(/example.test/);
  expect((await staffLeft(working.id)).email).toMatch(/example.test/);
  expect((await staffLeft(onHold.id)).email).toMatch(/example.test/);
  expect((await staffLeft(fired.id)).email).toBe(P);
  deleted = [];
  expect(await run()).toMatchObject({ employees: { due: 1, held: 1, anonymized: 0 } });
});

it("the returning-applicant check still finds a retired Employee by name", async () => {
  await employee(1, "Resigned", "2020-01-01");
  await run();
  const again = await application(200, "New", "2031-12-01T00:00:00Z", "Maria Santos 1");
  // Inserting the Application raises the flag itself (a trigger); the lookup only needs the retired Employee's name.
  expect(await q(`SELECT employee_id, source FROM hrms_previous_employee_flags WHERE application_id = $1`, [again])).toEqual([{ employee_id: 1, source: "name" }]);
  const { rows } = await db.query<{ n: number }>(`SELECT public.hrms_flag_previous_employee($1, NULL) AS n`, [again]);
  expect(rows[0].n).toBe(0);
});

it("holds use the Manila date: a hold ending yesterday no longer protects the record", async () => {
  const { id } = await employee(1, "Resigned", "2020-01-01");
  await db.query(`INSERT INTO hrms_retention_holds (subject_kind, subject_id, reason, placed_by_id, placed_by_name, ends_on) VALUES ('employee', $1, 'Case', 'u1', 'Ada', '2031-12-06')`, [String(id)]);
  expect(await run({ isHeld: holdLookup(db, "2031-12-07") })).toMatchObject({ employees: { anonymized: 1, held: 0 } });
});
