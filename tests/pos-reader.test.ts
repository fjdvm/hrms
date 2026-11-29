import { beforeEach, describe, expect, it } from "vitest";
import { PosReadError, posReader } from "@/lib/pos-reader";
import { FAKE_POS_KEY, FAKE_POS_URL, FakePosApi } from "./fake-pos-api";

let api: FakePosApi;
let waits: number[];
let settings: { url: string; key: string } | null;
const reader = () => posReader({ fetch: api.fetch, sleep: async (ms) => { waits.push(ms); }, settings: () => settings });
const NOV = { from: "2026-11-01", to: "2026-11-30" };
const failure = async (promise: Promise<unknown>) => {
  const error = await promise.then(() => undefined, (e: unknown) => e);
  expect(error).toBeInstanceOf(PosReadError);
  return error as PosReadError;
};

beforeEach(() => {
  api = new FakePosApi(); waits = []; settings = { url: FAKE_POS_URL, key: FAKE_POS_KEY };
});

describe("reading cashier sales", () => {
  it("asks for the days with the bearer key and maps the rows, the branches and the unattributed rows", async () => {
    api.add({ businessDate: "2026-11-12", grossSales: 640.5, orders: 2 });
    api.add({ businessDate: "2026-11-13", refundAmount: 320, grossSales: 0, orders: 0 });
    api.add({ businessDate: "2026-11-12", staffId: 1001, portalUserId: "u-ben", branchId: 2, branchName: "Bazaar Kiosk", branchType: "Bazaar", grossSales: 500 });
    api.add({ businessDate: "2026-11-12", staffId: 1500, portalUserId: null, grossSales: 70 });
    api.add({ businessDate: "2026-11-14", staffId: 1500, portalUserId: null, grossSales: 30, orders: 2 });
    api.add({ businessDate: "2026-12-01", grossSales: 999 });

    const read = await reader().readForImport(NOV);

    expect(api.calls).toEqual([{ url: `${FAKE_POS_URL}/api-pos/integrations/hrms/cashier-sales?from=2026-11-01&to=2026-11-30`, authorization: `Bearer ${FAKE_POS_KEY}` }]);
    expect(read.sales).toEqual([
      { portalUserId: "u-ana", staffId: 1000, locationId: 1, businessDate: "2026-11-12", orders: 2, grossSales: 640.5, refundAmount: 0, netSales: 640.5 },
      { portalUserId: "u-ben", staffId: 1001, locationId: 2, businessDate: "2026-11-12", orders: 1, grossSales: 500, refundAmount: 0, netSales: 500 },
      { portalUserId: "u-ana", staffId: 1000, locationId: 1, businessDate: "2026-11-13", orders: 0, grossSales: 0, refundAmount: 320, netSales: -320 }]);
    expect(read.locations).toEqual([{ locationId: 1, name: "Cainta", type: "Store", isActive: true }, { locationId: 2, name: "Bazaar Kiosk", type: "Bazaar", isActive: true }]);
    expect(read.unattributed).toEqual([{ staffId: 1500, locationId: 1, branchName: "Cainta", orders: 3, netSales: 100 }]);
    expect(read.leftOut).toEqual({ orders: 0, grossSales: 0 });
    expect(await reader().readSales(NOV)).toHaveLength(3);
    expect(await reader().readLocations(NOV)).toHaveLength(2);
  });

  it("treats an empty response as nothing to report", async () => {
    expect(await reader().readForImport(NOV)).toMatchObject({ sales: [], locations: [], unattributed: [] });
  });

  it("refuses a range that is not 1 to 62 real days before calling", async () => {
    for (const bad of [{ from: "2026-11-30", to: "2026-11-01" }, { from: "2026-11-01", to: "2027-01-31" }, { from: "2026-02-30", to: "2026-03-01" }, { from: "Nov 1", to: "2026-11-02" }]) {
      await expect(reader().readSales(bad)).rejects.toBeInstanceOf(RangeError);
    }
    expect((await reader().readSales({ from: "2026-12-01", to: "2027-01-31" }))).toEqual([]);
    expect(api.calls).toHaveLength(1);
  });
});

describe("failures", () => {
  it("is not configured without an address or a key, and calls nothing", async () => {
    for (const unset of [null]) { settings = unset; expect((await failure(reader().readSales(NOV))).reason).toBe("not-configured"); }
    expect(api.calls).toHaveLength(0);
  });

  it("retries a timeout after 10 s and then 30 s, then succeeds", async () => {
    api.timeouts = 2; api.add({ businessDate: "2026-11-12" });

    expect(await reader().readSales(NOV)).toHaveLength(1);
    expect(waits).toEqual([10_000, 30_000]);
    expect(api.calls).toHaveLength(3);
  });

  it("is unreachable after the retries, for a timeout and for a 5xx", async () => {
    api.timeouts = 9;
    expect(await failure(reader().readSales(NOV))).toMatchObject({ reason: "unreachable", code: "timeout" });
    expect(api.calls).toHaveLength(3);
    expect(waits).toEqual([10_000, 30_000]);

    api.timeouts = 0; api.status = 503; api.calls = []; waits = [];
    expect(await failure(reader().readSales(NOV))).toMatchObject({ reason: "unreachable", code: "503" });
    expect(api.calls).toHaveLength(3);
  });

  it("never retries a rejected key or a bad request", async () => {
    api.status = 401;
    expect((await failure(reader().readSales(NOV))).reason).toBe("key-rejected");
    api.status = 400;
    expect((await failure(reader().readSales(NOV))).reason).toBe("bad-request");
    expect(api.calls).toHaveLength(2);
    expect(waits).toEqual([]);
  });

  it("sends a wrong key and gets it rejected", async () => {
    settings = { url: FAKE_POS_URL, key: "another-key-another-key-another-key-xx" };
    expect((await failure(reader().readSales(NOV))).reason).toBe("key-rejected");
  });

  it("stops when the sale definition changed", async () => {
    api.definition = "net-sales-v2"; api.add({ businessDate: "2026-11-12" });
    expect(await failure(reader().readSales(NOV))).toMatchObject({ reason: "rules-changed" });
  });

  it("rejects a response or row with an unexpected shape as data changed, and says what", async () => {
    const good = { businessDate: "2026-11-12", staffId: 1000, portalUserId: "u-ana", branchId: 1, branchName: "Cainta", branchType: "Store", orders: 1, grossSales: 300, refundAmount: 0, netSales: 300 };
    const cases: [string, unknown][] = [
      ["not an object", []], ["no rows", { definition: "net-sales-v1" }],
      ["extra field", { definition: "net-sales-v1", rows: [{ ...good, customer: "x" }] }],
      ["missing field", { definition: "net-sales-v1", rows: [{ ...good, branchName: undefined }] }],
      ["string amount", { definition: "net-sales-v1", rows: [{ ...good, grossSales: "300" }] }],
      ["staff number below 1000", { definition: "net-sales-v1", rows: [{ ...good, staffId: 1 }] }],
      ["unknown branch type", { definition: "net-sales-v1", rows: [{ ...good, branchType: "Online" }] }],
      ["day outside the range", { definition: "net-sales-v1", rows: [{ ...good, businessDate: "2026-12-01" }] }],
      ["net sales that do not add up", { definition: "net-sales-v1", rows: [{ ...good, netSales: 250 }] }],
      ["negative gross sales", { definition: "net-sales-v1", rows: [{ ...good, grossSales: -5, netSales: -5 }] }],
      ["a duplicate row", { definition: "net-sales-v1", rows: [good, good] }],
      ["a branch under two names", { definition: "net-sales-v1", rows: [good, { ...good, businessDate: "2026-11-13", branchName: "Other" }] }],
    ];
    for (const [label, body] of cases) {
      api.body = body;
      const error = await failure(reader().readSales(NOV));
      expect(error.reason, label).toBe("data-changed");
      expect(error.problems.length, label).toBeGreaterThan(0);
    }
  });

  it("never puts the key or the address in an error", async () => {
    api.status = 401;
    const error = await failure(reader().readSales(NOV));
    expect(JSON.stringify({ message: error.message, problems: error.problems, code: error.code })).not.toMatch(new RegExp(`${FAKE_POS_KEY}|pos\\.test`));
  });
});
