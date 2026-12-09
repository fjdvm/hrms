import { afterEach, beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ applied: [] as unknown[], fail: null as Error | null, revalidated: [] as unknown[][] }));
vi.mock("next/cache", () => ({ revalidatePath: (...args: unknown[]) => { state.revalidated.push(args); } }));
vi.mock("@/lib/database", () => ({ database: {} }));
vi.mock("@/lib/workplaces/pos-staff-move", async (original) => {
  const actual = await original<typeof import("@/lib/workplaces/pos-staff-move")>();
  return { ...actual, applyPosStaffMove: async (_db: unknown, move: unknown) => { if (state.fail) throw state.fail; state.applied.push(move); return "moved"; } };
});
import { POST } from "@/app/api/pos/staff/reassigned/route";
import { proxy } from "@/proxy";
import { NextRequest } from "next/server";

const KEY = "k".repeat(40);
const call = (body: unknown, key: string | null = KEY) => POST(new Request("https://hrms.test/api/pos/staff/reassigned", { method: "POST",
  headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify(body) }));
const good = { sentAt: "2026-12-09T06:30:00Z", portalUserId: "u-ben", branchId: 5, previousBranchId: 2, assignedAt: "2026-12-09T06:30:00Z" };

beforeEach(() => { state.revalidated = []; state.applied = []; state.fail = null; vi.stubEnv("POS_SYNC_KEY", KEY); });
afterEach(() => vi.unstubAllEnvs());

it("applies the move for the POS key and says what it did", async () => {
  const response = await call(good);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ outcome: "moved" });
  expect(state.applied).toEqual([{ portalUserId: "u-ben", branchId: 5, previousBranchId: 2, assignedAt: "2026-12-09T06:30:00Z" }]);
  // The list, the profile and the history show the new branch on the next visit.
  expect(state.revalidated).toEqual([["/employee-information", "layout"]]);
});

it("answers 401 for no key, a wrong key or an unset key, and applies nothing", async () => {
  expect((await call(good, null)).status).toBe(401);
  expect((await call(good, "w".repeat(40))).status).toBe(401);
  vi.stubEnv("POS_SYNC_KEY", "");
  expect((await call(good)).status).toBe(401);
  expect(state.applied).toEqual([]);
});

it("answers 400 for a bad body and 503 when saving fails", async () => {
  for (const bad of [null, [], { ...good, branchId: 0 }, { ...good, portalUserId: " " }, { ...good, assignedAt: "soon" }, { ...good, previousBranchId: "2" }, { ...good, extra: 1 }]) {
    expect((await call(bad)).status).toBe(400);
  }
  expect((await call({ ...good, previousBranchId: null })).status).toBe(200);
  state.fail = new Error("down");
  expect((await call(good)).status).toBe(503);
});

it("is reachable without a session, like the branch change call", () => {
  const response = proxy(new NextRequest("https://hrms.test/api/pos/staff/reassigned", { method: "POST" }));
  expect(response.headers.get("location")).toBeNull();
});
