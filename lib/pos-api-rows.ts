import { POS_DEFINITION, PosReadError } from "./pos-api-client";

/**
 * Validates what the POS API returned, strictly, and maps it. A response or row with an unexpected shape (a missing or extra field, the
 * wrong kind of value, a day outside the range asked for, a duplicate row) is rejected as "data changed", never stored or repaired. A
 * different sale definition is "rules changed". A missing row means zero. Rows with no Portal user id are returned apart as `unattributed`
 * so the preview can name them; they are never stored.
 */

/** One cashier's figures for one branch and Manila business day. Amounts are in pesos; net sales can be negative on a refund day. */
export type PosSalesDay = { portalUserId: string; staffId: number; locationId: number; businessDate: string; orders: number; grossSales: number; refundAmount: number; netSales: number };
export type PosLocation = { locationId: number; name: string; type: string; isActive: boolean };
/** A row the POS could not tie to a Portal account: listed in the preview by staff number and branch, never stored. */
export type PosUnattributed = { staffId: number; locationId: number; branchName: string; orders: number; netSales: number };
export type PosCashierSales = { sales: PosSalesDay[]; locations: PosLocation[]; unattributed: PosUnattributed[] };

const ROW_KEYS = ["branchId", "branchName", "branchType", "businessDate", "grossSales", "netSales", "orders", "portalUserId", "refundAmount", "staffId"];
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const BRANCH_TYPES = ["Store", "Bazaar"];
const reject = (what: string): never => { throw new PosReadError("data-changed", [what]); };
const cents = (n: number) => Math.round(n * 100) / 100;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
function integer(value: unknown, what: string, min: number): number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= min ? value : reject(`unexpected ${what}`);
}
function money(value: unknown, what: string): number {
  return typeof value === "number" && Number.isFinite(value) && Math.abs(value) < 1e12 ? cents(value) : reject(`unexpected ${what}`);
}
function text(value: unknown, what: string, max: number): string {
  return typeof value === "string" && value.trim() !== "" && value.length <= max ? value : reject(`unexpected ${what}`);
}

export function mapCashierSales(body: unknown, range: { from: string; to: string }): PosCashierSales {
  if (!isRecord(body)) return reject("unexpected response shape");
  if (body.definition !== POS_DEFINITION) throw new PosReadError("rules-changed", [`sale definition ${typeof body.definition === "string" ? body.definition.slice(0, 40) : "missing"}`]);
  if (!Array.isArray(body.rows)) return reject("unexpected rows");
  const sales: PosSalesDay[] = [];
  const unattributed = new Map<string, PosUnattributed>();
  const locations = new Map<number, PosLocation>();
  const seen = new Set<string>();
  for (const row of body.rows as unknown[]) {
    if (!isRecord(row)) return reject("unexpected row shape");
    const given = Object.keys(row).sort();
    if (given.length !== ROW_KEYS.length || !given.every((key, index) => key === ROW_KEYS[index])) reject("unexpected row shape");
    const businessDate = text(row.businessDate, "business date", 10);
    if (!DAY.test(businessDate) || businessDate < range.from || businessDate > range.to) reject("unexpected business date");
    const staffId = integer(row.staffId, "staff number", 1000);
    const locationId = integer(row.branchId, "branch", 0);
    const name = text(row.branchName, "branch name", 200);
    const type = row.branchType;
    if (typeof type !== "string" || !BRANCH_TYPES.includes(type)) reject("unexpected branch type");
    const orders = integer(row.orders, "order count", 0);
    const grossSales = money(row.grossSales, "gross sales");
    const refundAmount = money(row.refundAmount, "refund amount");
    const netSales = money(row.netSales, "net sales");
    if (grossSales < 0 || refundAmount < 0) reject("unexpected negative amount");
    if (Math.abs(grossSales - refundAmount - netSales) > 0.005) reject("net sales do not add up");
    const key = `${businessDate}|${staffId}|${locationId}`;
    if (seen.has(key)) reject("duplicate row");
    seen.add(key);
    const previous = locations.get(locationId);
    if (previous && (previous.name !== name || previous.type !== type)) reject("a branch changed name or type within the response");
    locations.set(locationId, { locationId, name, type: type as string, isActive: true });
    if (row.portalUserId === null) {
      const slot = `${staffId}|${locationId}`;
      const total = unattributed.get(slot) ?? { staffId, locationId, branchName: name, orders: 0, netSales: 0 };
      total.orders += orders; total.netSales = cents(total.netSales + netSales);
      unattributed.set(slot, total);
    } else {
      sales.push({ portalUserId: text(row.portalUserId, "account id", 100), staffId, locationId, businessDate, orders, grossSales, refundAmount, netSales });
    }
  }
  return { sales, locations: [...locations.values()].sort((a, b) => a.locationId - b.locationId), unattributed: [...unattributed.values()].sort((a, b) => a.staffId - b.staffId || a.locationId - b.locationId) };
}
