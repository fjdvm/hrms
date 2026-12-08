/**
 * The POS cashier sales API client: one read-only GET, with the timeout and retries the POS team asks for. It sends the service key as a
 * bearer token, never logs it, and never exposes it to a browser. Only timeouts and 5xx are retried; a 400 or 401 is never retried.
 *
 * A failure is a typed `PosReadError`: "not-configured" (no address or key set), "unreachable" (timeout, network or 5xx after the retries),
 * "key-rejected" (401), "bad-request" (400), "rules-changed" (the sale definition is not `net-sales-v1`) or "data-changed" (the response is not
 * the shape HRMS expects). `fetch`, `sleep` and the timeout are injectable so tests drive it against a fake POS API.
 */
export type PosFailure = "not-configured" | "unreachable" | "key-rejected" | "bad-request" | "rules-changed" | "data-changed";

export class PosReadError extends Error {
  /** `problems` says what was wrong in words, with no key, address or customer data in it. */
  constructor(public readonly reason: PosFailure, public readonly problems: readonly string[] = [], public readonly code?: string) {
    super(`POS read failed: ${reason}`);
  }
}

export const POS_API_URL_ENV = "POS_API_URL";
export const POS_KEY_ENV = "POS_HRMS_SERVICE_KEY";
export const POS_DEFINITION = "net-sales-v1";
export const MAX_DAYS = 62;
export const TIMEOUT_MS = 90_000;
/** The branch list is read while HR waits on a screen, so it gives up sooner than the sales import. */
export const BRANCHES_TIMEOUT_MS = 20_000;
export const RETRY_WAITS_MS = [10_000, 30_000] as const;

export type PosApiSettings = { url: string; key: string };
export type PosApiDeps = { fetch?: typeof fetch; sleep?: (ms: number) => Promise<void>; timeoutMs?: number; settings?: () => PosApiSettings | null };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / 86_400_000;

export function settingsFromEnv(): PosApiSettings | null {
  const url = process.env[POS_API_URL_ENV]?.trim().replace(/\/+$/, "");
  const key = process.env[POS_KEY_ENV]?.trim();
  return url && key ? { url, key } : null;
}

/** True for a range of real days, `from` on or before `to`, and at most 62 days. */
export function isCallableRange(range: { from: string; to: string }): boolean {
  if (!DAY.test(range.from) || !DAY.test(range.to) || Number.isNaN(dayNumber(range.from)) || Number.isNaN(dayNumber(range.to))) return false;
  const days = dayNumber(range.to) - dayNumber(range.from) + 1;
  return days >= 1 && days <= MAX_DAYS;
}

/** Calls the cashier sales endpoint and returns the parsed JSON body, or throws a `PosReadError`. */
export function posApiClient(deps: PosApiDeps = {}) {
  const doFetch = deps.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const timeoutMs = deps.timeoutMs ?? TIMEOUT_MS;
  const settings = deps.settings ?? settingsFromEnv;

  async function attempt(target: string, key: string, limit: number = timeoutMs): Promise<unknown> {
    let response: Response;
    try {
      response = await doFetch(target, { method: "GET", headers: { Authorization: `Bearer ${key}`, Accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(limit) });
    } catch (error) {
      const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
      throw new PosReadError("unreachable", [], timedOut ? "timeout" : "network");
    }
    if (response.status === 401) throw new PosReadError("key-rejected", [], "401");
    if (response.status === 400) throw new PosReadError("bad-request", [], "400");
    if (response.status >= 500) throw new PosReadError("unreachable", [], String(response.status));
    if (!response.ok) throw new PosReadError("data-changed", [`unexpected status ${response.status}`], String(response.status));
    try {
      return await response.json();
    } catch {
      throw new PosReadError("data-changed", ["the response is not JSON"]);
    }
  }

  return {
    /**
     * The full list of POS stores and bazaars (`GET /api-pos/integrations/hrms/branches`), raw. One attempt and no retries: the Workplaces screen shows its
     * stored list first and must not wait a minute for a sleeping POS. Shorter timeout, same typed errors.
     */
    branches: async (): Promise<unknown> => {
      const configured = settings();
      if (!configured) throw new PosReadError("not-configured");
      return attempt(`${configured.url}/api-pos/integrations/hrms/branches`, configured.key, deps.timeoutMs ?? BRANCHES_TIMEOUT_MS);
    },
    /** The raw body for the Manila days `from` to `to` (inclusive), after up to two retries of a timeout or 5xx. */
    cashierSales: async (range: { from: string; to: string }): Promise<unknown> => {
      const configured = settings();
      if (!configured) throw new PosReadError("not-configured");
      if (!isCallableRange(range)) throw new RangeError(`Not a range of 1 to ${MAX_DAYS} days`);
      const target = `${configured.url}/api-pos/integrations/hrms/cashier-sales?from=${range.from}&to=${range.to}`;
      for (let tries = 0; ; tries += 1) {
        try {
          return await attempt(target, configured.key);
        } catch (error) {
          if (!(error instanceof PosReadError) || error.reason !== "unreachable" || tries >= RETRY_WAITS_MS.length) throw error;
          await sleep(RETRY_WAITS_MS[tries]);
        }
      }
    },
  };
}
