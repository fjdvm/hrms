import { isCallableRange, posApiClient, type PosApiDeps } from "./pos-api-client";
import { mapCashierSales, type PosCashierSales, type PosLocation, type PosSalesDay } from "./pos-api-rows";

export { PosReadError, type PosFailure } from "./pos-api-client";
export type { PosLocation, PosSalesDay, PosUnattributed } from "./pos-api-rows";
export type PosLeftOut = { orders: number; grossSales: number };
/** What one import reads. `leftOut` is always zero: the API does not report it, and the preview drops it in a later ticket. */
export type PosImportRead = PosCashierSales & { leftOut: PosLeftOut };

/**
 * The POS reader: net sales per Portal account, branch and Manila business day, from the POS team's read-only cashier sales API. It writes
 * nothing. A failure is a typed `PosReadError` (see `pos-api-client.ts`). The import service decides what to do with the rows; this module saves none.
 *
 * `deps` (fetch, sleep, timeout, settings) are injectable so tests drive it against a fake POS API.
 */
export function posReader(deps: PosApiDeps = {}) {
  const client = posApiClient(deps);
  const read = async (range: { from: string; to: string }): Promise<PosCashierSales> => {
    if (!isCallableRange(range)) throw new RangeError("Not a range of days");
    return mapCashierSales(await client.cashierSales(range), range);
  };
  return {
    /** Net sales for the Manila days `from` to `to` (inclusive, "YYYY-MM-DD", at most 62 days) for accounts the POS knows. */
    readSales: async (range: { from: string; to: string }): Promise<PosSalesDay[]> => (await read(range)).sales,
    /** Everything one import needs from one call: the sales, the branches that had sales, and the rows with no Portal account. */
    readForImport: async (range: { from: string; to: string }): Promise<PosImportRead> => ({ ...(await read(range)), leftOut: { orders: 0, grossSales: 0 } }),
    /** The branches that had sales in the range. */
    readLocations: async (range: { from: string; to: string }): Promise<PosLocation[]> => (await read(range)).locations,
  };
}
