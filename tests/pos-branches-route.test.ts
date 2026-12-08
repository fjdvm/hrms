import { afterEach, beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ applied: [] as unknown[], fail: null as Error | null }));
vi.mock("@/lib/database", () => ({ database: {} }));
vi.mock("@/lib/workplaces/apply-pos-branches", async () => {
  class WorkplaceNameClash extends Error {}
  return { WorkplaceNameClash, applyPosBranches: async (_db: unknown, branches: unknown) => { if (state.fail) throw state.fail; state.applied.push(branches); return { added: 1, renamed: 0, closed: 0, reopened: 0 }; } };
});
import { POST } from "@/app/api/pos/branches/changed/route";
import { WorkplaceNameClash } from "@/lib/workplaces/apply-pos-branches";

const KEY = "k".repeat(40);
const call = (body: unknown, key: string | null = KEY) => POST(new Request("https://hrms.test/api/pos/branches/changed", { method: "POST",
  headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify(body) }));
const good = { sentAt: "2026-12-08T06:30:00Z", change: { branchId: 2, kind: "renamed" }, branches: [{ branchId: 2, branchName: "Cainta Branch", branchType: "Store", isActive: true }] };

beforeEach(() => { state.applied = []; state.fail = null; vi.stubEnv("POS_SYNC_KEY", KEY); });
afterEach(() => vi.unstubAllEnvs());

it("applies the list for the POS key", async () => {
  const response = await call(good);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ applied: { added: 1, renamed: 0, closed: 0, reopened: 0 } });
  expect(state.applied).toHaveLength(1);
});

it("answers 401 for no key, a wrong key, an unset key or a short key, and applies nothing", async () => {
  expect((await call(good, null)).status).toBe(401);
  expect((await call(good, "w".repeat(40))).status).toBe(401);
  vi.stubEnv("POS_SYNC_KEY", "");
  expect((await call(good)).status).toBe(401);
  vi.stubEnv("POS_SYNC_KEY", "short");
  expect((await call(good, "short")).status).toBe(401);
  expect(state.applied).toEqual([]);
});

it("answers 400 for a bad change kind or list, 409 for a name clash and 503 otherwise", async () => {
  expect((await call({ ...good, change: { kind: "exploded" } })).status).toBe(400);
  expect((await call({ ...good, branches: [{ branchId: 0 }] })).status).toBe(400);
  expect((await call({ ...good, branches: "nope" })).status).toBe(400);
  state.fail = new WorkplaceNameClash();
  expect((await call(good)).status).toBe(409);
  state.fail = new Error("down");
  expect((await call(good)).status).toBe(503);
});
