import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { employeeDocumentsFor, type EmployeeDocumentFiles } from "@/lib/employee-document-replace";
import { employeesFor } from "@/lib/employees";
import { UploadRefused, refusalFor, scannerBusyMessage } from "@/lib/upload-rejection";
import { FakePortal, portalFetch, FAKE_PORTAL_URL, FAKE_SECRET, FAKE_SYSTEM } from "./fake-portal";

let db: PGlite;
let portal: FakePortal;
let handle: string;
let files: EmployeeDocumentFiles & { requestUpload: ReturnType<typeof vi.fn>; confirm: ReturnType<typeof vi.fn> };
let counter = 0;
const staff = { name: "Ada Okafor", username: "ada", email: "ada@example.test", role: "HR Officer" };
const replace = (session: string | undefined = handle) => employeeDocumentsFor(session, db, files);
const pdf = (over: Record<string, unknown> = {}) => ({ filename: "NBI new.pdf", contentType: "application/pdf", size: 1200, ...over });
/** Both steps, as the browser does them. */
async function swap(type: "nbi" | "resume" = "nbi", file = pdf(), session: string | undefined = handle) {
  const requested = await replace(session).requestReplacement(1, type, file);
  return { ...requested, applied: await replace(session).confirmReplacement(1, type, requested.fileId) };
}
const current = async (type = "nbi") => (await db.query<{ source: string; file_id: string; file_name: string; valid_until: string | null }>(
  `SELECT source, file_id, file_name, valid_until::text FROM hrms_employee_documents WHERE employee_id = 1 AND document_type = $1`, [type])).rows[0];
const history = async () => (await db.query<{ file_ref: string; file_name: string | null; source: string; replaced_by: string }>(
  `SELECT file_ref, file_name, source, replaced_by FROM hrms_document_file_history ORDER BY id`)).rows;
const trail = async () => (await db.query<{ kind: string; field: string; old_value: unknown; new_value: unknown; actor_name: string }>(
  `SELECT kind, field, old_value, new_value, actor_name FROM hrms_employee_audit WHERE field LIKE 'document:%' AND kind = 'edit' ORDER BY id`)).rows;
const events = async () => (await db.query<{ payload: Record<string, any> }>(`SELECT payload FROM hrms_audit_outbox ORDER BY id`)).rows.map((row) => row.payload); // eslint-disable-line @typescript-eslint/no-explicit-any

beforeEach(async () => {
  counter = 0;
  files = {
    requestUpload: vi.fn(async () => ({ fileId: `new-file-${++counter}`, uploadUrl: "https://upload.test/put" })),
    confirm: vi.fn(async () => {}),
  };
  db = new PGlite();
  for (const fixture of ["careers-job-postings.sql", "careers-applications.sql"]) await db.exec(await readFile(new URL(`./fixtures/${fixture}`, import.meta.url), "utf8"));
  await db.exec(`CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text, email text)`);
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter((n) => n.endsWith(".sql")).sort()) await db.exec(await readFile(new URL(name, directory), "utf8"));
  portal = new FakePortal();
  handle = portal.signIn(staff, ["Employee Information"]);
  vi.stubGlobal("fetch", portalFetch(portal));
  vi.stubEnv("PORTAL_URL", FAKE_PORTAL_URL);
  vi.stubEnv("PORTAL_SYSTEM_NAME", FAKE_SYSTEM);
  vi.stubEnv("PORTAL_SYSTEM_SECRET", FAKE_SECRET);
  vi.stubEnv("HRMS_DEV_BYPASS", "");
  vi.stubEnv("HRMS_EMPLOYEE_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"));
  vi.stubEnv("API_GATEWAY_URL", "");
  await db.exec(`INSERT INTO hrms_offers (application_id,monthly_salary,start_date,employment_type,schedule,probation,reports_to,branch,created_by_name)
    VALUES (-1,19000,'2026-01-01','Full-time','Mon-Fri','6 months','Liza','Cainta','Ada');
    INSERT INTO hrms_employees (employee_number,offer_id,application_id,full_name,email,position,branch,start_date,monthly_salary,employment_type,schedule,probation,reports_to,hired_by_name)
    VALUES ('BR-EMP-0001',1,-1,'Maria Santos','maria@example.test','Cashier','Cainta','2026-01-01',19000,'Full-time','Mon-Fri','6 months','Liza','Ada');
    INSERT INTO hrms_employee_documents (employee_id,document_type,source,file_id,file_name,uploaded_at,valid_until)
    VALUES (1,'nbi','upload','old-file','NBI old.pdf','2026-02-01','2026-08-01');`);
});
afterEach(async () => { await db.close(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("swaps the file in, keeps the old one as staff-only history, and records an audited edit", async () => {
  const { fileId, applied } = await swap();
  expect(applied).toBe(true);
  expect(await current()).toEqual({ source: "upload", file_id: fileId, file_name: "NBI new.pdf", valid_until: null });
  expect(await history()).toEqual([{ file_ref: "old-file", file_name: "NBI old.pdf", source: "upload", replaced_by: "staff" }]);
  expect(await trail()).toEqual([{ kind: "edit", field: "document:nbi", old_value: "NBI old.pdf", new_value: "NBI new.pdf", actor_name: "Ada Okafor" }]);
  expect(files.confirm).toHaveBeenCalledWith(fileId);
  const detail = await employeesFor(handle, db).read(1);
  expect(detail.canEdit.documents).toBe(true);
  expect(detail.documentHistory).toMatchObject([{ type: "nbi", fileName: "NBI old.pdf", source: "upload", replacedBy: "staff" }]);
  expect(detail.documents.find((document) => document.type === "nbi")).toMatchObject({ fileName: "NBI new.pdf", viewUrl: "/api/employees/1/documents/nbi" });
});

it("queues one audit event with ids only", async () => {
  await swap();
  const [event] = await events();
  expect(event).toMatchObject({ source: "HRMS", module: "Employee Information", action: "employee.document_replaced", actor: { type: "user" },
    target: { type: "employee", id: "1" }, metadata: { employee_id: 1, document_type: "nbi", had_previous: true } });
  const text = JSON.stringify(event);
  for (const secret of ["NBI old", "NBI new", "old-file", "Maria Santos", "maria@example.test"]) expect(text).not.toContain(secret);
});

it("keeps the file that came with the Application, by its Application Document id", async () => {
  await db.exec(`INSERT INTO hrms_employee_documents (employee_id,document_type,source,file_id,file_name) VALUES (1,'resume','application','11','Resume.pdf')`);
  await swap("resume", pdf({ filename: "Resume 2.pdf" }));
  expect(await history()).toEqual([{ file_ref: "11", file_name: "Resume.pdf", source: "application", replaced_by: "staff" }]);
  expect(await current("resume")).toMatchObject({ source: "upload", file_name: "Resume 2.pdf" });
});

it("fills a missing document without history, still as an audited edit", async () => {
  await swap("resume", pdf({ filename: "Resume.pdf" }));
  expect(await history()).toEqual([]);
  expect(await trail()).toEqual([{ kind: "edit", field: "document:resume", old_value: null, new_value: "Resume.pdf", actor_name: "Ada Okafor" }]);
  expect((await events())[0].metadata.had_previous).toBe(false);
});

it("confirming again changes nothing: no second history row, trail entry or event", async () => {
  const { fileId } = await swap();
  expect(await replace().confirmReplacement(1, "nbi", fileId)).toBe(false);
  expect(await history()).toHaveLength(1);
  expect(await trail()).toHaveLength(1);
  expect(await events()).toHaveLength(1);
  expect(files.confirm).toHaveBeenCalledTimes(1);
});

it("only the Staff member who asked can confirm, and only for that Employee and document", async () => {
  const requested = await replace().requestReplacement(1, "nbi", pdf());
  const other = portal.signIn({ ...staff, username: "bo", email: "bo@example.test" }, ["Employee Information"]);
  await expect(replace(other).confirmReplacement(1, "nbi", requested.fileId)).rejects.toMatchObject({ reason: "not-found" });
  await expect(replace().confirmReplacement(1, "sss", requested.fileId)).rejects.toMatchObject({ reason: "not-found" });
  await expect(replace().confirmReplacement(1, "nbi", "someone-elses-file")).rejects.toMatchObject({ reason: "not-found" });
  expect((await current()).file_id).toBe("old-file");
  expect(await history()).toEqual([]);
});

it("refuses a bad file before asking file-storage for anything", async () => {
  const bad = [pdf({ contentType: "application/zip" }), pdf({ size: 11 * 1024 * 1024 }), pdf({ size: 0 }), pdf({ filename: "  " }), pdf({ filename: "a<b.pdf" }), pdf({ filename: "x".repeat(201) }), pdf({ size: 1.5 }), pdf({ contentType: undefined })];
  for (const file of bad) await expect(replace().requestReplacement(1, "nbi", file)).rejects.toMatchObject({ reason: "validation" });
  await expect(replace().requestReplacement(1, "passport" as never, pdf())).rejects.toMatchObject({ reason: "validation" });
  expect(files.requestUpload).not.toHaveBeenCalled();
  expect((await db.query(`SELECT 1 FROM hrms_employee_document_uploads`)).rows).toHaveLength(0);
});

it("refuses without the Module, with an invalid session and for an Employee that does not exist", async () => {
  const noModule = portal.signIn({ ...staff, username: "cy", email: "cy@example.test" }, ["Offers"]);
  await expect(replace(noModule).requestReplacement(1, "nbi", pdf())).rejects.toMatchObject({ reason: "denied" });
  await expect(replace(noModule).confirmReplacement(1, "nbi", "x")).rejects.toMatchObject({ reason: "denied" });
  await expect(replace("unknown").requestReplacement(1, "nbi", pdf())).rejects.toMatchObject({ reason: "invalid" });
  await expect(replace().requestReplacement(99, "nbi", pdf())).rejects.toMatchObject({ reason: "not-found" });
  await expect(replace().requestReplacement(0, "nbi", pdf())).rejects.toMatchObject({ reason: "validation" });
  expect(files.requestUpload).not.toHaveBeenCalled();
});

it("leaves everything as it was when file-storage is unavailable, and lets a retry finish", async () => {
  files.requestUpload.mockRejectedValueOnce(new Error("down"));
  await expect(replace().requestReplacement(1, "nbi", pdf())).rejects.toMatchObject({ reason: "unavailable" });
  expect((await db.query(`SELECT 1 FROM hrms_employee_document_uploads`)).rows).toHaveLength(0);
  const requested = await replace().requestReplacement(1, "nbi", pdf());
  files.confirm.mockRejectedValueOnce(new Error("down"));
  await expect(replace().confirmReplacement(1, "nbi", requested.fileId)).rejects.toMatchObject({ reason: "unavailable" });
  expect((await current()).file_id).toBe("old-file");
  expect(await history()).toEqual([]);
  expect(await replace().confirmReplacement(1, "nbi", requested.fileId)).toBe(true);
  expect((await current()).file_id).toBe(requested.fileId);
});

it.each(["type-mismatch", "malware", "unsafe-pdf", "encrypted-pdf", "unsafe-office-file", "not-text", "unreadable-image", "image-too-large"])(
  "shows the plain message when file-storage refuses the file for %s, and leaves the document and its history as they were", async (reason) => {
    const requested = await replace().requestReplacement(1, "nbi", pdf());
    files.confirm.mockRejectedValueOnce(refusalFor(422, reason));
    const error = await replace().confirmReplacement(1, "nbi", requested.fileId).catch((e) => e);
    expect(error).toMatchObject({ reason: "unavailable", problem: refusalFor(422, reason)!.message });
    expect(error.problem).not.toContain(reason);
    expect((await current()).file_id).toBe("old-file");
    expect(await history()).toEqual([]);
  });

it("asks for a retry while the scanner is down, keeps the upload pending and finishes on the same file", async () => {
  const requested = await replace().requestReplacement(1, "nbi", pdf());
  files.confirm.mockRejectedValueOnce(new UploadRefused(scannerBusyMessage, true));
  await expect(replace().confirmReplacement(1, "nbi", requested.fileId)).rejects.toMatchObject({ reason: "unavailable", problem: scannerBusyMessage });
  expect((await current()).file_id).toBe("old-file");
  expect(await replace().confirmReplacement(1, "nbi", requested.fileId)).toBe(true);
  expect((await current()).file_id).toBe(requested.fileId);
});

it("gives no message for an ordinary outage, so no raw error text reaches Staff", async () => {
  const requested = await replace().requestReplacement(1, "nbi", pdf());
  files.confirm.mockRejectedValueOnce(new Error("connect ECONNREFUSED 10.0.0.4:8080"));
  const error = await replace().confirmReplacement(1, "nbi", requested.fileId).catch((e) => e);
  expect(error).toMatchObject({ reason: "unavailable" });
  expect(error.problem).toBeUndefined();
});
