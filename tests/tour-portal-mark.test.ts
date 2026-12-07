import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { validateSession } from "@/lib/portal/client";
import { accessFor } from "@/lib/portal/access";

const staff = { id: "u1", name: "Ada", username: "ada", email: "a@b.c", role: "Admin" };
const answer = (body: Record<string, unknown>) => vi.stubGlobal("fetch", vi.fn(async () => Response.json({ active: true, staff, ...body })));

beforeEach(() => {
  vi.stubEnv("PORTAL_URL", "https://portal.test");
  vi.stubEnv("PORTAL_SYSTEM_NAME", "HRMS");
  vi.stubEnv("PORTAL_SYSTEM_SECRET", "secret");
  vi.stubEnv("HRMS_DEV_BYPASS", "");
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("reads the Portal's tour_eligible mark: true only when it is the boolean true", async () => {
  answer({ tour_eligible: true });
  expect(await validateSession("h", "Dashboard")).toMatchObject({ decision: "allowed", tourEligible: true });
  for (const mark of [false, "true", 1, null]) {
    answer({ tour_eligible: mark });
    expect(await validateSession("h", "Dashboard"), String(mark)).toMatchObject({ decision: "allowed", tourEligible: false });
  }
});

it("an older Portal that sends no mark means not eligible and everything else is read as before", async () => {
  answer({});
  expect(await validateSession("h", "Dashboard")).toEqual({ decision: "allowed", staff, tourEligible: false });
});

it("the shell overview carries the mark with the Staff member and pages, and the dev bypass is never eligible", async () => {
  answer({ tour_eligible: true });
  const overview = await accessFor("h", { bypass: false }).overview();
  expect(overview).toMatchObject({ decision: "allowed", staff, tourEligible: true });
  expect(await accessFor(undefined, { bypass: true }).overview()).toMatchObject({ decision: "allowed", tourEligible: false });
});
