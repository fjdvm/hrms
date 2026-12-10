import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Opened } from "@/lib/attendance-import/service";
import { attendanceImportFor, AttendanceImportError } from "@/lib/attendance-import/service";
import type { ImportFiles } from "@/lib/attendance-import/files";
import type { FileProblem } from "@/lib/attendance-import/file-messages";
import { FakePortal, portalFetch, FAKE_PORTAL_URL, FAKE_SECRET, FAKE_SYSTEM } from "./fake-portal";
import { csv, workbook } from "./attendance-import-fixture";

let db: PGlite;
let portal: FakePortal;
let handle: string;
const staff = { name: "Ada", username: "ada", email: "ada@example.test", role: "HR Officer" };

class FakeFiles implements ImportFiles {
  bytes = new Map<string, Uint8Array>();
  problem: FileProblem | null = null;
  removed: string[] = [];
  async requestUpload() { return { fileId: "f1", uploadUrl: "https://upload.example.test/f1" }; }
  async confirm() { return this.problem; }
  async read(fileId: string) { return this.bytes.get(fileId) ?? null; }
  async remove(fileId: string) { this.removed.push(fileId); }
}
let files: FakeFiles;
const importer = (session = handle) => attendanceImportFor(session, db, files);
const put = (bytes: Uint8Array, id = "f1") => { files.bytes.set(id, bytes); return id; };
const reason = async (work: Promise<unknown>) => work.then(() => "no error", (error: unknown) => error instanceof AttendanceImportError ? `${error.reason}:${error.problem ?? ""}` : String(error));

beforeEach(async () => {
  db = new PGlite();
  for (const fixture of ["careers-job-postings.sql", "careers-applications.sql"]) await db.exec(await readFile(new URL(`./fixtures/${fixture}`, import.meta.url), "utf8"));
  await db.exec(`CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text, email text)`);
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter((n) => n.endsWith(".sql")).sort()) await db.exec(await readFile(new URL(name, directory), "utf8"));
  portal = new FakePortal();
  handle = portal.signIn(staff, ["Attendance"]);
  vi.stubGlobal("fetch", portalFetch(portal));
  vi.stubEnv("PORTAL_URL", FAKE_PORTAL_URL); vi.stubEnv("PORTAL_SYSTEM_NAME", FAKE_SYSTEM); vi.stubEnv("PORTAL_SYSTEM_SECRET", FAKE_SECRET);
  vi.stubEnv("HRMS_DEV_BYPASS", "");
  files = new FakeFiles();
  await db.exec(`INSERT INTO hrms_offers (application_id,monthly_salary,start_date,employment_type,schedule,probation,reports_to,branch,created_by_name)
    VALUES (-1,19000,'2026-01-01','Full-time','Mon-Fri','6 months','Liza','Cainta','Ada'), (-2,19000,'2026-01-01','Full-time','Mon-Fri','6 months','Liza','Cainta','Ada'), (-3,19000,'2026-01-01','Full-time','Mon-Fri','6 months','Liza','Cainta','Ada');
    INSERT INTO hrms_employees (employee_number,offer_id,application_id,full_name,email,position,branch,start_date,monthly_salary,employment_type,schedule,probation,reports_to,hired_by_name,biometric_id,status)
    VALUES ('BR-EMP-0001',1,-1,'Maria Santos','maria@example.test','Cashier','Cainta','2026-01-01',19000,'Full-time','Mon-Fri','6 months','Liza','Ada','101','Regular'),
           ('BR-EMP-0002',2,-2,'Juan Cruz','juan@example.test','Cook','Cainta','2026-01-01',19000,'Full-time','Mon-Fri','6 months','Liza','Ada',NULL,'Regular'),
           ('BR-EMP-0003',3,-3,'Pedro Reyes','pedro@example.test','Cook','Cainta','2026-01-01',19000,'Full-time','Mon-Fri','6 months','Liza','Ada',NULL,'Regular');`);
});
afterEach(async () => { await db.close(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const rows = async () => (await db.query<{ employee_id: number; date: string; time_in: string; time_out: string | null }>(`SELECT employee_id, date::text, time_in::text, time_out::text FROM hrms_performance_attendance ORDER BY employee_id, date`)).rows;
const link = (deviceId: string, employeeId: number) => ({ deviceId, employeeId });

/** The review a scanner export opens on (a table that needs its columns mapped is a different answer). */
async function reviewOf(opened: Promise<Opened>) {
  const result = await opened;
  if (result.kind !== "review") throw new Error("expected a review");
  return result.review;
}

describe("opening the file", () => {
  it("asks file-storage for an upload address only for .xls, .xlsx or .csv up to 25 MB", async () => {
    expect(await importer().start({ fileName: "All.xls", size: 1000 })).toMatchObject({ fileId: "f1" });
    expect(await reason(importer().start({ fileName: "All.pdf", size: 1000 }))).toBe("validation:wrong-type");
    expect(await reason(importer().start({ fileName: "All.xls", size: 26 * 1024 * 1024 }))).toBe("validation:too-large");
  });

  it("recognises the scanner report and reviews it, saving nothing", async () => {
    put(workbook("biff8"));
    const review = await reviewOf(importer().open("f1"));
    expect(review).toMatchObject({ period: { from: "2026-11-01", to: "2026-11-04" }, people: 3, linked: 1, usable: 3, replaces: 0 });
    expect(review.unlinked.map((u) => [u.deviceId, u.suggested?.employeeId ?? null])).toEqual([["102", 2], ["999", 3]]);
    expect(review.rejectedList.map((r) => r.reason).sort()).toEqual(["invalid-time", "unlinked", "unlinked", "unlinked"]);
    expect(review.openDays).toBe(1);
    expect(await rows()).toEqual([]);
  });

  it("shows the right message and saves nothing when file-storage rejects the file or its scanner is down", async () => {
    put(workbook("biff8"));
    files.problem = "malware";
    expect(await reason(importer().open("f1"))).toBe("validation:malware");
    files.problem = "scanner-unavailable";
    expect(await reason(importer().open("f1"))).toBe("validation:scanner-unavailable");
    expect(await rows()).toEqual([]);
  });

  it("refuses a file that is not a scanner report, one that is not a spreadsheet, and an id that is not an import file", async () => {
    put(workbook("xlsx", [["Name", "Age"], ["Ana", "20"]], "Summary"));
    expect(await reason(importer().open("f1"))).toBe("validation:not-scanner");
    put(new Uint8Array([1, 2, 3, 4]), "f2");
    expect(await reason(importer().open("f2"))).toBe("validation:not-scanner");
    expect(await reason(importer().open("missing"))).toBe("validation:not-scanner");
  });

  it("works for .xlsx and .csv exactly as for .xls", async () => {
    for (const bytes of [workbook("xlsx"), csv()]) { put(bytes); expect(await reviewOf(importer().open("f1"))).toMatchObject({ people: 3, usable: 3 }); }
  });

  it("is also open to Staff who hold the Performance Module, which has its own Import attendance button", async () => {
    const performance = portal.signIn({ ...staff, username: "pia" }, ["Performance"]);
    put(workbook("biff8"));
    expect(await reviewOf(importer(performance).open("f1"))).toMatchObject({ people: 3, usable: 3 });
  });

  it("is refused for Staff without the Attendance or Performance Module", async () => {
    const other = portal.signIn({ ...staff, username: "bo" }, ["Training"]);
    put(workbook("biff8"));
    expect(await reason(importer(other).open("f1"))).toBe("denied:");
  });
});

describe("saving", () => {
  it("saves usable rows by Employee and date through the Performance tables, links the confirmed number, and deletes the file", async () => {
    put(workbook("biff8"));
    const saved = await importer().save("f1", "All_Report.xls", { links: [link("102", 2)], skipUnlinked: true });
    expect(saved).toMatchObject({ usable: 5, rejected: 2, replaced: 0 });
    expect(await rows()).toEqual([
      { employee_id: 1, date: "2026-11-01", time_in: "08:01:00", time_out: "17:03:00" },
      { employee_id: 1, date: "2026-11-02", time_in: "07:58:00", time_out: null },
      { employee_id: 1, date: "2026-11-04", time_in: "09:00:00", time_out: "18:00:00" },
      { employee_id: 2, date: "2026-11-01", time_in: "08:10:00", time_out: "17:00:00" },
      { employee_id: 2, date: "2026-11-02", time_in: "08:11:00", time_out: "17:01:00" },
    ]);
    expect((await db.query<{ biometric_id: string }>(`SELECT biometric_id FROM hrms_employees WHERE id = 2`)).rows[0].biometric_id).toBe("102");
    expect(files.removed).toEqual(["f1"]);
    const next = await reviewOf(importer().open("f1"));
    expect(next).toMatchObject({ linked: 2, replaces: 5 });
  });

  it("a repeat import replaces rather than doubles", async () => {
    put(workbook("biff8"));
    await importer().save("f1", "A.xls", { links: [link("102", 2)], skipUnlinked: true });
    const again = await importer().save("f1", "A.xls", { links: [], skipUnlinked: true });
    expect(again.replaced).toBe(5);
    expect(await rows()).toHaveLength(5);
  });

  it("asks HR to link or skip every unlinked number before saving, and skipping leaves those rows out as rejected", async () => {
    put(workbook("biff8"));
    expect(await reason(importer().save("f1", "A.xls", { links: [], skipUnlinked: false }))).toBe("validation:unlinked-remaining");
    expect(await rows()).toEqual([]);
    const saved = await importer().save("f1", "A.xls", { links: [], skipUnlinked: true });
    expect(saved).toMatchObject({ usable: 3, rejected: 4 });
  });

  it("refuses choices that do not fit: a number not in the file, an Employee who already has an ID, or a repeat", async () => {
    put(workbook("biff8"));
    for (const links of [[link("555", 2)], [link("102", 1)], [link("102", 2), link("999", 2)], [link("102", 2), link("102", 3)], [link("101", 2)]]) {
      expect(await reason(importer().save("f1", "A.xls", { links, skipUnlinked: true }))).toBe("validation:choices-invalid");
    }
    expect((await db.query(`SELECT 1 FROM hrms_employees WHERE biometric_id IS NOT NULL AND id <> 1`)).rows).toEqual([]);
  });

  it("refuses a number another Employee got in the meantime, saving nothing", async () => {
    put(workbook("biff8"));
    await db.exec(`UPDATE hrms_employees SET biometric_id = '102' WHERE id = 3`);
    expect(await reason(importer().save("f1", "A.xls", { links: [link("102", 2)], skipUnlinked: true }))).toBe("validation:choices-invalid");
    expect(await rows()).toEqual([]);
  });

  it("saves nothing when no row is usable, and refuses a bad file name", async () => {
    put(workbook("biff8"));
    await db.exec(`UPDATE hrms_employees SET biometric_id = NULL WHERE id = 1`);
    expect(await reason(importer().save("f1", "A.xls", { links: [], skipUnlinked: true }))).toBe("validation:no-usable-rows");
    expect(await reason(importer().save("f1", "../A.xls", { links: [], skipUnlinked: true }))).toBe("validation:name-invalid");
  });

  it("queues Audit events with counts only: no file name, person name, punch time or Biometric ID", async () => {
    put(workbook("biff8"));
    await importer().save("f1", "Secret_Report_Maria.xls", { links: [link("102", 2)], skipUnlinked: true });
    const events = (await db.query<{ payload: { action: string; module: string; metadata: Record<string, number>; target: unknown; description: string } }>(`SELECT payload FROM hrms_audit_outbox`)).rows.map((r) => r.payload);
    expect(events.map((e) => e.action).sort()).toEqual(["attendance_file.imported", "biometric_id.linked"]);
    const imported = events.find((e) => e.action === "attendance_file.imported")!;
    expect(imported.metadata).toEqual({ usable_count: 5, rejected_count: 2, replaced_count: 0 });
    expect(events.find((e) => e.action === "biometric_id.linked")!.metadata).toEqual({ linked_count: 1 });
    const text = JSON.stringify(events);
    for (const secret of ["Secret_Report", "Maria", "Juan", "Pedro", "08:01", "17:03", "102", "101", "999", ".xls"]) expect(text).not.toContain(secret);
    expect(events.every((e) => e.module === "Attendance Biometrics")).toBe(true);
  });
});

describe("files that are not a scanner export", () => {
  const TABLE = [["Employee No.", "Date", "In", "Out", "Full name"], ["101", "2026-11-03", "08:51", "18:42", "MARIA"], ["102", "2026-11-03", "09:00", "17:00", "JUAN"], ["101", "03/11/2026", "09:00", "17:00", "MARIA"], ["102", "2026-11-04", "9.00", "", "JUAN"]];
  const MAP = { biometricId: 0, date: 1, timeIn: 2, timeOut: 3 };
  const table = (rows = TABLE) => csv(rows);

  it("asks for the columns, with a suggestion from the headings and a few example rows, and saves nothing", async () => {
    put(table());
    const opened = await importer().open("f1");
    expect(opened).toMatchObject({ kind: "columns", columns: { headers: ["Employee No.", "Date", "In", "Out", "Full name"], rowCount: 4, mapping: MAP, remembered: false } });
    if (opened.kind === "columns") expect(opened.columns.sample).toHaveLength(3);
    expect(await rows()).toEqual([]);
  });

  it("a scanner export never asks for columns", async () => {
    put(workbook("biff8"));
    expect((await importer().open("f1")).kind).toBe("review");
  });

  it("previews through the mapping, rejecting a bad date or time with a reason, never fixing it", async () => {
    put(table());
    const preview = await importer().preview("f1", { links: [], skipUnlinked: false }, MAP);
    expect(preview).toMatchObject({ people: 2, linked: 1, usable: 1 });
    expect(preview.unlinked.map((u) => u.deviceId)).toEqual(["102"]);
    expect(preview.rejectedReasons).toEqual(expect.arrayContaining([{ reason: "invalid-date", count: 1 }, { reason: "invalid-time", count: 1 }]));
  });

  it("refuses a mapping that does not fit, and one that is missing", async () => {
    put(table());
    expect(await reason(importer().preview("f1", { links: [], skipUnlinked: false }, { ...MAP, date: 0 }))).toBe("validation:mapping-invalid");
    expect(await reason(importer().preview("f1", { links: [], skipUnlinked: false }))).toBe("validation:not-scanner");
  });

  it("saves the rows through the same tables, and remembers the mapping so the same columns skip the step next time", async () => {
    put(table());
    const saved = await importer().save("f1", "export.csv", { links: [link("102", 2)], skipUnlinked: false }, MAP, true);
    expect(saved).toMatchObject({ usable: 2, rejected: 2 });
    expect(await rows()).toEqual([
      { employee_id: 1, date: "2026-11-03", time_in: "08:51:00", time_out: "18:42:00" },
      { employee_id: 2, date: "2026-11-03", time_in: "09:00:00", time_out: "17:00:00" },
    ]);
    expect((await db.query(`SELECT biometric_id_column, date_column, time_in_column, time_out_column FROM hrms_attendance_column_mappings`)).rows).toEqual([{ biometric_id_column: 0, date_column: 1, time_in_column: 2, time_out_column: 3 }]);
    put(table());
    const again = await importer().open("f1");
    expect(again).toMatchObject({ kind: "review", mapping: MAP, review: { people: 2, linked: 2 } });
  });

  it("does not remember the mapping unless HR asked, and never stores a heading, file name or value", async () => {
    put(table());
    await importer().save("f1", "export.csv", { links: [link("102", 2)], skipUnlinked: false }, MAP, false);
    expect((await db.query(`SELECT 1 FROM hrms_attendance_column_mappings`)).rows).toEqual([]);
    put(table());
    await importer().save("f1", "secret-name.csv", { links: [], skipUnlinked: false }, MAP, true);
    expect(JSON.stringify((await db.query(`SELECT * FROM hrms_attendance_column_mappings`)).rows)).not.toMatch(/secret-name|Employee|MARIA/);
  });

  it("a different set of headings does not use a remembered mapping", async () => {
    put(table());
    await importer().save("f1", "a.csv", { links: [link("102", 2)], skipUnlinked: false }, MAP, true);
    put(table([["No", "Day", "Clock in", "Clock out", "Name"], ["101", "2026-11-03", "08:00", "17:00", "MARIA"]]));
    expect((await importer().open("f1")).kind).toBe("columns");
  });

  it("audit events carry counts only", async () => {
    put(table());
    await importer().save("f1", "export.csv", { links: [link("102", 2)], skipUnlinked: false }, MAP, true);
    const events = JSON.stringify((await db.query(`SELECT * FROM hrms_audit_outbox`)).rows);
    expect(events).not.toMatch(/export\.csv|MARIA|JUAN|08:51/);
  });
});
