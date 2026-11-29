/**
 * A small stand-in for the POS cashier sales API (`GET /api-pos/integrations/hrms/cashier-sales`): one bearer key, at most 62 days a call,
 * rows filtered to the days asked for, and the failure modes HRMS must survive. It knows nothing about HRMS internals.
 */
export const FAKE_POS_URL = "https://pos.test";
export const FAKE_POS_KEY = "fake-pos-service-key-fake-pos-service-key";

export type FakePosRow = {
  businessDate: string; staffId: number; portalUserId: string | null; branchId: number; branchName: string; branchType: "Store" | "Bazaar";
  orders: number; grossSales: number; refundAmount: number; netSales: number;
};

const day = (value: string | null) => (value && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) ? Date.parse(`${value}T00:00:00Z`) / 86_400_000 : null);

export class FakePosApi {
  rows: FakePosRow[] = [];
  definition = "net-sales-v1";
  /** Answer this status to every call (for 5xx and 4xx cases). */
  status: number | null = null;
  /** Fail this many calls with a timeout, then answer normally. */
  timeouts = 0;
  /** Answer 200 with this body instead of the generated one. */
  body: unknown = undefined;
  /** Every call as received: the address and the Authorization header. */
  calls: { url: string; authorization: string | null }[] = [];

  /** A cashier's day of sales. Net sales default to gross minus refunds. */
  add(row: Partial<FakePosRow> & { businessDate: string }) {
    const grossSales = row.grossSales ?? 300;
    const refundAmount = row.refundAmount ?? 0;
    this.rows.push({ staffId: 1000, portalUserId: "u-ana", branchId: 1, branchName: "Cainta", branchType: "Store", orders: 1, grossSales, refundAmount, netSales: grossSales - refundAmount, ...row });
  }

  fetch: typeof fetch = async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    this.calls.push({ url: url.href, authorization: new Headers(init?.headers).get("Authorization") });
    if (this.timeouts > 0) { this.timeouts -= 1; throw new DOMException("The operation timed out.", "TimeoutError"); }
    if (this.status !== null) return new Response(JSON.stringify({ message: "status" }), { status: this.status });
    if (this.calls.at(-1)!.authorization !== `Bearer ${FAKE_POS_KEY}`) return new Response(JSON.stringify({ message: "unauthorized" }), { status: 401 });
    const from = day(url.searchParams.get("from"));
    const to = day(url.searchParams.get("to"));
    if (from === null || to === null || to < from || to - from + 1 > 62) return new Response(JSON.stringify({ message: "bad range" }), { status: 400 });
    if (this.body !== undefined) return Response.json(this.body);
    const f = url.searchParams.get("from")!; const t = url.searchParams.get("to")!;
    const rows = this.rows.filter((row) => row.businessDate >= f && row.businessDate <= t)
      .sort((a, b) => a.businessDate.localeCompare(b.businessDate) || a.branchId - b.branchId || a.staffId - b.staffId);
    return Response.json({ definition: this.definition, timeZone: "Asia/Manila", from: f, to: t, generatedAt: "2026-12-01T02:00:00Z", rows });
  };
}
