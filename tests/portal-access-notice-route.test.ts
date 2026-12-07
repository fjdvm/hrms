import { beforeEach, expect, it, vi } from "vitest";

const receive = vi.fn();
vi.mock("@/lib/portal-access-notice", async (original) => ({ ...(await original<typeof import("@/lib/portal-access-notice")>()), portalNoticeReceiver: () => ({ receive }) }));
import { PortalNoticeError } from "@/lib/portal-access-notice";
import { POST } from "@/app/api/portal/access-cutoff/notice/route";

const call = (token?: string, body: unknown = { id: "n-1" }) => POST(new Request("http://hrms.test/api/portal/access-cutoff/notice", {
  method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) }));

beforeEach(() => { receive.mockReset(); vi.stubEnv("PORTAL_SYSTEM_SECRET", "portal-secret"); });

it("refuses a caller without the Portal secret", async () => {
  expect((await call()).status).toBe(401);
  expect((await call("wrong")).status).toBe(401);
  expect(receive).not.toHaveBeenCalled();
});

it("answers 200 for a valid delivery, matched or not", async () => {
  receive.mockResolvedValueOnce({ matched: false });
  const response = await call("portal-secret");
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ ok: true, matched: false });
});

it("answers 400 for a malformed delivery and 503 when HRMS fails", async () => {
  receive.mockRejectedValueOnce(new PortalNoticeError("validation"));
  expect((await call("portal-secret")).status).toBe(400);
  receive.mockRejectedValueOnce(new Error("db down"));
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect((await call("portal-secret")).status).toBe(503);
});
