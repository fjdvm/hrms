import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GoLiveError, ImportError, performanceFor } from "@/lib/performance";
import { posReader } from "@/lib/pos-reader";
import { FAKE_POS_KEY, FAKE_POS_URL, FakePosApi } from "./fake-pos-api";
import { FAKE_PORTAL_URL, FAKE_SECRET, FAKE_SYSTEM, FakePortal, portalFetch } from "./fake-portal";

let db: PGlite;
let api: FakePosApi;
let posSettings: { url: string; key: string } | null;
let portal: FakePortal;
let handle: string;
const clock = new Date("2026-12-01T02:00:00Z");
const staff = { id: "u-ada", name: "Ada Okafor", username: "ada", email: "ada@example.test", role: "HR Officer" };
const performance = (session: string | undefined = handle) => performanceFor(session, db, () => clock, {}, undefined, posReader({ fetch: api.fetch, sleep: async () => {}, settings: () => posSettings }));

beforeEach(async () => {
  api = new FakePosApi(); posSettings = { url: FAKE_POS_URL, key: FAKE_POS_KEY };
  db = new PGlite();
  await db.exec(await readFile(new URL("./fixtures/careers-job-postings.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("./fixtures/careers-applications.sql", import.meta.url), "utf8"));
  await db.exec(`CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text NOT NULL, email text NOT NULL UNIQUE)`);
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter((name) => name.endsWith(".sql")).sort()) await db.exec(await readFile(new URL(name, directory), "utf8"));
  await db.exec(`CREATE SCHEMA neon_auth; CREATE TABLE neon_auth."user" (id text PRIMARY KEY);`);
  portal = new FakePortal();
  handle = portal.signIn(staff, ["Performance"]);
  vi.stubGlobal("fetch", portalFetch(portal));
  vi.stubEnv("PORTAL_URL", FAKE_PORTAL_URL);
  vi.stubEnv("PORTAL_SYSTEM_NAME", FAKE_SYSTEM);
  vi.stubEnv("PORTAL_SYSTEM_SECRET", FAKE_SECRET);
  vi.stubEnv("HRMS_DEV_BYPASS", "");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(async () => { if (!db.closed) await db.close(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

const BRANCHES: Record<number, { name: string; type: "Store" | "Bazaar" }> = { 1: { name: "Cainta", type: "Store" }, 2: { name: "Bazaar Kiosk", type: "Bazaar" } };
const ACCOUNTS: Record<number, string> = { 1000: "u-ana", 1001: "u-ben" };
/** One POS sale on the Manila day `day`; sales by the same cashier, branch and day add up into one row, as the POS API returns them. */
function sale(day: string, { staff = 1000, total = 300, location = 1 }: { staff?: number; total?: number; location?: number } = {}) {
  const row = api.rows.find((r) => r.businessDate === day && r.staffId === staff && r.branchId === location);
  if (row) { row.orders += 1; row.grossSales += total; row.netSales += total; return; }
  api.add({ businessDate: day, staffId: staff, portalUserId: ACCOUNTS[staff] ?? null, branchId: location, branchName: BRANCHES[location].name, branchType: BRANCHES[location].type, grossSales: total });
}
const stored = async () => (await db.query<{ portal_user_id: string; location_id: number; business_date: string; orders: number; gross_sales: string; refund_amount: string; net_sales: string }>(
  `SELECT portal_user_id, location_id, business_date::text, orders, gross_sales::text, refund_amount::text, net_sales::text FROM hrms_pos_sales_daily ORDER BY business_date, location_id, portal_user_id`)).rows;
const count = async (table: string) => Number((await db.query<{ n: string }>(`SELECT count(*)::text AS n FROM ${table}`)).rows[0].n);
const audit = async () => (await db.query<{ actor_id: string; actor_name: string; action: string; subject: string; subject_id: string; detail: Record<string, unknown> }>(
  `SELECT actor_id, actor_name, action, subject, subject_id, detail FROM hrms_performance_audit WHERE action LIKE 'pos-%' ORDER BY id`)).rows;
const importError = async (promise: Promise<unknown>) => {
  const error = await promise.then(() => undefined, (e: unknown) => e);
  expect(error).toBeInstanceOf(ImportError);
  return error as ImportError;
};

describe("the go-live date", () => {
  it("is unset at first, and is set, validated and audited with the Staff member", async () => {
    expect(await performance().posGoLive()).toBeNull();
    const set = await performance().setPosGoLive("2026-11-10");

    expect(set).toMatchObject({ date: "2026-11-10", setByName: "Ada Okafor" });
    expect(await performance().posGoLive()).toMatchObject({ date: "2026-11-10" });
    expect(await audit()).toEqual([{ actor_id: "u-ada", actor_name: "Ada Okafor", action: "pos-go-live-date-set", subject: "setting", subject_id: "pos_go_live_date", detail: { from: null, to: "2026-11-10" } }]);

    await performance().setPosGoLive("2026-11-10");
    expect(await audit()).toHaveLength(1);
    await performance().setPosGoLive("2026-11-12");
    expect((await audit())[1].detail).toEqual({ from: "2026-11-10", to: "2026-11-12" });
    for (const bad of ["2026-02-30", "10 November", "", undefined, 20261110]) await expect(performance().setPosGoLive(bad)).rejects.toBeInstanceOf(GoLiveError);
    expect(await audit()).toHaveLength(2);
  });
});

describe("the import is blocked until the go-live date is set", () => {
  it("refuses a preview and an import without reading the POS or saving anything", async () => {
    sale("2026-11-20");

    expect((await importError(performance().previewPosImport())).problem).toBe("go-live-not-set");
    expect((await importError(performance().importPosSales())).problem).toBe("go-live-not-set");
    expect(api.calls).toHaveLength(0);
    expect(await count("hrms_pos_sales_daily")).toBe(0);
    expect(await count("hrms_pos_imports")).toBe(0);
  });

  it("refuses a go-live date still ahead of the months it would read", async () => {
    await performance().setPosGoLive("2027-02-01");

    expect((await importError(performance().previewPosImport())).problem).toBe("go-live-not-reached");
    expect(api.calls).toHaveLength(0);
  });
});

describe("preview and confirm", () => {
  beforeEach(async () => {
    await performance().setPosGoLive("2026-11-10");
  });

  it("previews the months, orders, net sales and accounts, ignores rows with no Portal account, and saves nothing", async () => {
    sale("2026-11-12", { total: 300 });
    sale("2026-11-12", { total: 100 });
    sale("2026-12-01", { staff: 1001, total: 500, location: 2 });
    api.add({ businessDate: "2026-11-12", staffId: 1500, portalUserId: null, grossSales: 50 });
    portal.directory = [{ id: "u-ben", username: "ben", name: "Ben Reyes", modules: [] }];

    const preview = await performance().previewPosImport();

    expect(preview).toEqual({
      range: { from: "2026-11-10", to: "2026-12-31" }, goLiveDate: "2026-11-10",
      months: [{ month: "2026-11", orders: 2, netSales: 400, cashiers: 1, linkedCashiers: 0 }, { month: "2026-12", orders: 1, netSales: 500, cashiers: 1, linkedCashiers: 0 }],
      totals: { days: 2, orders: 3, grossSales: 900, refundAmount: 0, netSales: 900 },
      accounts: { linked: 0, unlinked: [
        { portalUserId: "u-ben", name: "Ben Reyes", staffNumber: "1001", branch: "Bazaar Kiosk", orders: 1, netSales: 500 },
        { portalUserId: "u-ana", name: null, staffNumber: "1000", branch: "Cainta", orders: 2, netSales: 400 }] },
      matched: [], rulesVersion: "net-sales-v1", unattributed: [{ staffNumber: "1500", branch: "Cainta", orders: 1, netSales: 50 }],
    });
    expect(await count("hrms_pos_sales_daily")).toBe(0);
    expect(await count("hrms_pos_imports")).toBe(0);
    expect(await count("hrms_pos_locations")).toBe(0);
    expect(await audit()).toHaveLength(1);
  });

  it("counts a linked account as linked", async () => {
    sale("2026-11-12");
    const offer = (await db.query<{ id: number }>(`INSERT INTO hrms_offers (application_id, status, monthly_salary, start_date, employment_type, schedule, probation, reports_to, branch, created_by_name)
      VALUES (1, 'Accepted', 19000, '2026-01-05', 'Full-time', 'Mon-Fri', 'None', 'Paolo', 'Cainta branch', 'Ada') RETURNING id`)).rows[0].id;
    const employee = (await db.query<{ id: number }>(`INSERT INTO hrms_employees (employee_number, offer_id, application_id, full_name, email, position, department, branch, start_date, monthly_salary, employment_type, schedule, probation, reports_to, status, hired_by_name)
      VALUES ('2026-001', $1, 1, 'Ana Cruz', 'ana@example.test', 'Branch Cashier', 'Retail', 'Cainta branch', '2026-01-05', 19000, 'Full-time', 'Mon-Fri', 'None', 'Paolo', 'Regular', 'Ada') RETURNING id`, [offer])).rows[0].id;
    await db.query(`INSERT INTO hrms_pos_account_links (portal_user_id, employee_id, linked_by_id, linked_by_name) VALUES ('u-ana', $1, 'u', 'U')`, [employee]);

    const preview = await performance().previewPosImport();
    expect(preview.accounts).toEqual({ linked: 1, unlinked: [] });
    expect(preview.matched).toEqual(["Ana Cruz"]);
    expect(preview.months).toEqual([{ month: "2026-11", orders: 1, netSales: 300, cashiers: 1, linkedCashiers: 1 }]);
  });

  it("saves on confirm in one go: the figures, the branches, the import record and the audit, and nothing before the go-live date", async () => {
    sale("2026-11-05", { total: 999 });
    sale("2026-11-12", { total: 300 });
    sale("2026-11-12", { total: 100 });
    sale("2026-12-01", { staff: 1001, total: 500, location: 2 });
    api.add({ businessDate: "2026-11-12", staffId: 1500, portalUserId: null, grossSales: 70 });

    const saved = await performance().importPosSales();

    expect(saved).toMatchObject({ range: { from: "2026-11-10", to: "2026-12-31" }, days: 2, orders: 3, netSales: 900, removedDays: 0, importedByName: "Ada Okafor" });
    expect((await db.query(`SELECT portal_user_id, staff_number FROM hrms_pos_accounts ORDER BY 1`)).rows).toEqual([{ portal_user_id: "u-ana", staff_number: 1000 }, { portal_user_id: "u-ben", staff_number: 1001 }]);
    expect(await stored()).toEqual([
      { portal_user_id: "u-ana", location_id: 1, business_date: "2026-11-12", orders: 2, gross_sales: "400.00", refund_amount: "0.00", net_sales: "400.00" },
      { portal_user_id: "u-ben", location_id: 2, business_date: "2026-12-01", orders: 1, gross_sales: "500.00", refund_amount: "0.00", net_sales: "500.00" }]);
    expect((await db.query(`SELECT pos_location_id, name, pos_type, hrms_branch FROM hrms_pos_locations ORDER BY 1`)).rows).toEqual([
      { pos_location_id: 1, name: "Cainta", pos_type: "Store", hrms_branch: null }, { pos_location_id: 2, name: "Bazaar Kiosk", pos_type: "Bazaar", hrms_branch: null }]);
    expect(await performance().listPosImports()).toEqual([expect.objectContaining({ id: saved.id, from: "2026-11-10", to: "2026-12-31", days: 2, orders: 3, netSales: 900, unlinkedAccounts: 2, importedByName: "Ada Okafor" })]);
    expect((await audit())[1]).toEqual({ actor_id: "u-ada", actor_name: "Ada Okafor", action: "pos-sales-imported", subject: "pos-import", subject_id: String(saved.id),
      detail: { from: "2026-11-10", to: "2026-12-31", days: 2, orders: 3, netSales: 900, unlinkedAccounts: 2 } });
  });

  it("holds no customer data, order number or order line: only the aggregates", async () => {
    const columns = (await db.query<{ column_name: string }>(`SELECT column_name FROM information_schema.columns WHERE table_name = 'hrms_pos_sales_daily' ORDER BY ordinal_position`)).rows.map((r) => r.column_name);

    expect(columns).toEqual(["portal_user_id", "location_id", "business_date", "orders", "gross_sales", "refund_amount", "net_sales", "import_id"]);
  });

  it("upserts on a re-import, removes a day the POS no longer returns, and leaves days outside the range alone", async () => {
    sale("2026-11-12", { total: 300 });
    sale("2026-11-13", { total: 200 });
    await db.query(`INSERT INTO hrms_pos_imports (range_from, range_to, days, orders, net_sales, unlinked_accounts, imported_by_id, imported_by_name) VALUES ('2026-09-01', '2026-10-31', 1, 1, 80, 0, 'u', 'U')`);
    await db.query(`INSERT INTO hrms_pos_sales_daily VALUES ('u-ana', 1, '2026-09-15', 1, 80, 0, 80, 1)`);
    await performance().importPosSales();

    // The 13th is voided, the 12th is corrected to 350, and a late sale of 40 lands on the 12th.
    api.rows = [];
    sale("2026-11-12", { total: 350 });
    sale("2026-11-12", { total: 40 });
    const again = await performance().importPosSales();

    expect(again.removedDays).toBe(1);
    expect((await stored()).map((r) => [r.business_date, r.orders, r.net_sales])).toEqual([["2026-09-15", 1, "80.00"], ["2026-11-12", 2, "390.00"]]);
    expect(await count("hrms_pos_imports")).toBe(3);
    expect(await count("hrms_pos_locations")).toBe(1);
  });
});

describe("errors save nothing", () => {
  beforeEach(async () => {
    await performance().setPosGoLive("2026-11-10");
    sale("2026-11-12");
  });
  const nothingSaved = async () => {
    expect(await count("hrms_pos_sales_daily")).toBe(0);
    expect(await count("hrms_pos_imports")).toBe(0);
    expect(await count("hrms_pos_locations")).toBe(0);
    expect((await audit()).map((row) => row.action)).toEqual(["pos-go-live-date-set"]);
  };

  it("when the POS is unreachable, after the retries", async () => {
    api.status = 503;

    expect((await importError(performance().importPosSales())).problem).toBe("pos-unreachable");
    expect((await importError(performance().previewPosImport())).problem).toBe("pos-unreachable");
    expect(api.calls).toHaveLength(6);
    await nothingSaved();
  });

  it("when the POS rejects the key", async () => {
    api.status = 401;

    expect((await importError(performance().importPosSales())).problem).toBe("pos-key-rejected");
    expect(api.calls).toHaveLength(1);
    await nothingSaved();
  });

  it("when the POS sale definition changed", async () => {
    api.definition = "net-sales-v2";

    const error = await importError(performance().importPosSales());
    expect(error).toMatchObject({ problem: "pos-rules-changed", problems: ["sale definition net-sales-v2"] });
    await nothingSaved();
  });

  it("when the POS answers in a shape HRMS does not know", async () => {
    api.body = { definition: "net-sales-v1", rows: [{ nope: true }] };

    expect((await importError(performance().importPosSales())).problem).toBe("pos-rules-changed");
    await nothingSaved();
  });

  it("when the POS address or key is not set", async () => {
    posSettings = null;

    expect((await importError(performance().importPosSales())).problem).toBe("pos-not-configured");
    expect(api.calls).toHaveLength(0);
    await nothingSaved();
  });
});

describe("access", () => {
  it("needs the Performance Module for every POS import operation", async () => {
    const other = performance(portal.signIn({ ...staff, id: "u-bo", username: "bo", name: "Bo Lee" }, ["Applications"]));

    await expect(other.setPosGoLive("2026-11-10")).rejects.toThrow();
    await expect(other.previewPosImport()).rejects.toThrow();
    await expect(other.importPosSales()).rejects.toThrow();
    await expect(other.posGoLive()).rejects.toThrow();
    expect(await count("hrms_performance_settings")).toBe(0);
  });
});

describe("import duration", () => {
  it("lets the Performance page run an import for as long as a cold POS start and the retries need", async () => {
    const page = await readFile(new URL("../app/(hrms)/performance/page.tsx", import.meta.url), "utf8");

    expect(Number(/export const maxDuration = (\d+);/.exec(page)?.[1])).toBeGreaterThanOrEqual(300);
  });
});
