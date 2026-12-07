import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { BULK_LIMIT } from "@/lib/account-request-bulk";
import { employeesFor } from "@/lib/employees";
import { FAKE_PORTAL_URL, FAKE_SECRET, FAKE_SYSTEM, FakePortal, portalFetch } from "./fake-portal";

let db: PGlite;
let portal: FakePortal;
const staff = { id: "u-1", name: "Ada Manager", username: "ada", email: "ada@example.test", role: "HRMS Manager" };
const sign = (role = "HRMS Manager", modules = ["Employee Onboarding"]) => portal.signIn({ ...staff, role }, modules);
const employees = (session = sign()) => employeesFor(session, db);
const cashiers = { roleId: "role-cashier", moduleIds: ["m-pos"] };
const officers = { roleId: "role-officer", moduleIds: ["m-applications", "m-offers"] };
const hire = (employeeId: number, workEmail: string, neededFrom?: string) => ({ employeeId, workEmail, neededFrom });
const count = async (sql: string) => (await db.query<{ n: number }>(sql)).rows[0].n;
const received = () => portal.receivedRequests as { reference: string; employee: { workEmail: string }; roleId: string; neededFrom: string; note: string | null }[];
const outbox = async () => (await db.query<{ payload: Record<string, any> }>(`SELECT payload FROM hrms_audit_outbox WHERE payload->>'action' LIKE 'account_request.%'`)).rows.map((row) => row.payload); // eslint-disable-line @typescript-eslint/no-explicit-any

beforeEach(async () => {
  db = new PGlite();
  for (const fixture of ["careers-job-postings.sql", "careers-applications.sql"]) await db.exec(await readFile(new URL(`./fixtures/${fixture}`, import.meta.url), "utf8"));
  await db.exec(`CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text, email text)`);
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter((n) => n.endsWith(".sql")).sort()) await db.exec(await readFile(new URL(name, directory), "utf8"));
  portal = new FakePortal();
  vi.stubGlobal("fetch", portalFetch(portal));
  vi.stubEnv("PORTAL_URL", FAKE_PORTAL_URL);
  vi.stubEnv("PORTAL_SYSTEM_NAME", FAKE_SYSTEM);
  vi.stubEnv("PORTAL_SYSTEM_SECRET", FAKE_SECRET);
  vi.stubEnv("HRMS_DEV_BYPASS", "");
  await db.exec(`INSERT INTO hrms_offers (application_id,monthly_salary,start_date,employment_type,schedule,probation,reports_to,branch,created_by_name)
    VALUES (-1,19000,'2026-12-05','Full-time','Mon-Fri','6 months','Liza','Cainta','Ada'),(-2,19000,'2026-12-01','Full-time','Mon-Fri','6 months','Liza','Cainta','Ada'),(-3,19000,'2026-12-03','Full-time','Mon-Fri','6 months','Liza','Cainta','Ada');
    INSERT INTO hrms_employees (employee_number,offer_id,application_id,full_name,email,position,branch,start_date,monthly_salary,employment_type,schedule,probation,reports_to,hired_by_name)
    VALUES ('BR-EMP-0001',1,-1,'Maria Santos','maria@example.test','Cashier','Cainta','2026-12-05',19000,'Full-time','Mon-Fri','6 months','Liza','Ada'),
      ('BR-EMP-0002',2,-2,'Jose Reyes','jose@example.test','Cashier','Cainta','2026-12-01',19000,'Full-time','Mon-Fri','6 months','Liza','Ada'),
      ('BR-EMP-0003',3,-3,'Ana Cruz','ana@example.test','HR Officer','Cainta','2026-12-03',19000,'Full-time','Mon-Fri','6 months','Liza','Ada')`);
});
afterEach(async () => { await db.close(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("sends one request per hire, oldest start date first, each with its own reference, and records ONE count-only Audit event", async () => {
  const result = await employees().requestAccounts({ note: "Please prioritise", groups: [
    { ...cashiers, hires: [hire(1, "maria@brenraphaels.ph"), hire(2, "jose@brenraphaels.ph", "2026-11-20")] },
    { ...officers, hires: [hire(3, "ana@brenraphaels.ph")] },
  ] });
  expect(result).toMatchObject({ sent: 3, notSent: 0 });
  expect(result.outcomes.map((o) => [o.employeeId, o.status === "sent" ? o.reference : null])).toEqual([[2, "RQ-0001"], [3, "RQ-0002"], [1, "RQ-0003"]]);
  expect(received().map((r) => [r.reference, r.employee.workEmail, r.roleId, r.neededFrom, r.note])).toEqual([
    ["RQ-0001", "jose@brenraphaels.ph", "role-cashier", "2026-11-20", "Please prioritise"],
    ["RQ-0002", "ana@brenraphaels.ph", "role-officer", "2026-12-03", "Please prioritise"],
    ["RQ-0003", "maria@brenraphaels.ph", "role-cashier", "2026-12-05", "Please prioritise"],
  ]);
  expect(await count(`SELECT count(*)::int AS n FROM hrms_account_requests WHERE status = 'requested'`)).toBe(3);
  const events = await outbox();
  expect(events).toHaveLength(1);
  expect(events[0]).toMatchObject({ source: "HRMS", module: "Employee Information", action: "account_request.bulk_requested", actor: { id: "u-1" }, metadata: { requested_count: 3, not_sent_count: 0 } });
  expect(JSON.stringify(events[0])).not.toMatch(/Maria|Jose|Ana Cruz|brenraphaels\.ph|prioritise|Cashier/);
});

it("an email already on an active request fails that hire alone, with its reason, and the rest are sent", async () => {
  await employees().requestAccount(3, { workEmail: "taken@brenraphaels.ph", ...officers });
  portal.receivedRequests.length = 0;
  const result = await employees().requestAccounts({ groups: [{ ...cashiers, hires: [hire(1, "maria@brenraphaels.ph"), hire(2, "taken@brenraphaels.ph")] }] });
  expect(result).toMatchObject({ sent: 1, notSent: 1 });
  expect(result.outcomes.find((o) => o.employeeId === 2)).toMatchObject({ status: "not-sent", reason: "email-taken", message: expect.stringMatching(/already on another request/) });
  expect(result.outcomes.find((o) => o.employeeId === 1)).toMatchObject({ status: "sent" });
  expect(await count(`SELECT count(*)::int AS n FROM hrms_account_requests WHERE employee_id = 2`)).toBe(0);
  expect((await outbox())[0]).toMatchObject({ metadata: { requested_count: 1, not_sent_count: 1 } });
});

it("a Portal User with that email fails that hire alone, and Retry sends only that hire once the email is changed", async () => {
  portal.portalUserEmails = ["jose@brenraphaels.ph"];
  const first = await employees().requestAccounts({ groups: [{ ...cashiers, hires: [hire(1, "maria@brenraphaels.ph"), hire(2, "jose@brenraphaels.ph")] }] });
  expect(first.outcomes.find((o) => o.employeeId === 2)).toMatchObject({ status: "not-sent", reason: "email-taken" });
  portal.receivedRequests.length = 0;
  const retry = await employees().requestAccounts({ groups: [{ ...cashiers, hires: [hire(2, "jose.reyes@brenraphaels.ph")] }] });
  expect(retry).toMatchObject({ sent: 1, notSent: 0 });
  expect(received().map((r) => r.employee.workEmail)).toEqual(["jose.reyes@brenraphaels.ph"]);
  expect(await count(`SELECT count(*)::int AS n FROM hrms_account_requests`)).toBe(2);
});

it("the Portal being down for one hire fails that hire alone and leaves no row for it", async () => {
  portal.failingWorkEmails = ["jose@brenraphaels.ph"];
  const result = await employees().requestAccounts({ groups: [{ ...cashiers, hires: [hire(1, "maria@brenraphaels.ph"), hire(2, "jose@brenraphaels.ph")] }] });
  expect(result).toMatchObject({ sent: 1, notSent: 1 });
  expect(result.outcomes.find((o) => o.employeeId === 2)).toMatchObject({ status: "not-sent", reason: "unavailable", message: expect.stringMatching(/could not reach the Portal/) });
  expect(await count(`SELECT count(*)::int AS n FROM hrms_account_requests WHERE employee_id = 2`)).toBe(0);
  portal.failingWorkEmails = [];
  expect(await employees().requestAccounts({ groups: [{ ...cashiers, hires: [hire(2, "jose@brenraphaels.ph")] }] })).toMatchObject({ sent: 1 });
});

it("a hire with a bad email is refused on its own with the field's message; nothing sent means no Audit event", async () => {
  const result = await employees().requestAccounts({ groups: [{ ...cashiers, hires: [hire(1, "maria")] }] });
  expect(result.outcomes[0]).toMatchObject({ status: "not-sent", reason: "validation", message: expect.stringMatching(/valid work email/) });
  expect(await outbox()).toEqual([]);
});

it("takes at most 25 hires and refuses a hire listed twice or an empty batch before anything is sent", async () => {
  const many = Array.from({ length: BULK_LIMIT + 1 }, (_, i) => hire(i + 1, `h${i}@brenraphaels.ph`));
  await expect(employees().requestAccounts({ groups: [{ ...cashiers, hires: many }] })).rejects.toMatchObject({ reason: "validation", detail: { status: "limit" } });
  await expect(employees().requestAccounts({ groups: [{ ...cashiers, hires: [hire(1, "a@brenraphaels.ph")] }, { ...officers, hires: [hire(1, "b@brenraphaels.ph")] }] })).rejects.toMatchObject({ reason: "validation" });
  await expect(employees().requestAccounts({ groups: [] })).rejects.toMatchObject({ reason: "validation" });
  await expect(employees().requestAccounts(null)).rejects.toMatchObject({ reason: "validation" });
  expect(portal.receivedRequests).toEqual([]);
  const exactly = Array.from({ length: BULK_LIMIT }, (_, i) => hire(i + 1, `h${i}@brenraphaels.ph`));
  const result = await employees().requestAccounts({ groups: [{ ...cashiers, hires: exactly }] });
  expect(result.outcomes).toHaveLength(BULK_LIMIT); // 22 of them have no Employee record, so they fail alone; the three real ones are sent
  expect(result.sent).toBe(3);
  expect(result.outcomes.filter((o) => o.status === "not-sent" && o.reason === "not-found")).toHaveLength(BULK_LIMIT - 3);
});

it("only Admin, Super Admin and HRMS Manager may send in bulk; everyone else is refused without touching the Portal or database", async () => {
  const batch = { groups: [{ ...cashiers, hires: [hire(1, "maria@brenraphaels.ph")] }] };
  await expect(employees(sign("HR Officer")).requestAccounts(batch)).rejects.toMatchObject({ reason: "denied" });
  await expect(employees(sign("Super Admin", ["Employee Information"])).requestAccounts(batch)).rejects.toMatchObject({ reason: "denied" });
  await expect(employees("unknown").requestAccounts(batch)).rejects.toMatchObject({ reason: "invalid" });
  expect(portal.receivedRequests).toEqual([]);
  expect(await count(`SELECT count(*)::int AS n FROM hrms_account_requests`)).toBe(0);
  await expect(employees(sign("Super Admin")).requestAccounts(batch)).resolves.toMatchObject({ sent: 1 });
});

it("the single Request user account flow is unchanged and a hire already requested in bulk is refused as active", async () => {
  await employees().requestAccounts({ groups: [{ ...cashiers, hires: [hire(1, "maria@brenraphaels.ph")] }] });
  await expect(employees().requestAccount(1, { workEmail: "other@brenraphaels.ph", ...cashiers })).rejects.toMatchObject({ reason: "conflict" });
  const again = await employees().requestAccounts({ groups: [{ ...cashiers, hires: [hire(1, "other@brenraphaels.ph")] }] });
  expect(again.outcomes[0]).toMatchObject({ status: "not-sent", reason: "conflict" });
});
