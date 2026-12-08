import { expect, it, vi } from "vitest";
import { posApiClient, PosReadError } from "@/lib/pos-api-client";

const settings = () => ({ url: "https://pos.test", key: "secret-key-for-tests-only-0123456789" });
const client = (answer: () => Response | Promise<Response>) => {
  const fetch = vi.fn(async () => answer());
  return { fetch, api: posApiClient({ fetch: fetch as unknown as typeof globalThis.fetch, settings, sleep: async () => {} }) };
};

it("reads the branch list with the service key as a bearer token", async () => {
  const { api, fetch } = client(() => Response.json({ branches: [] }));
  expect(await api.branches()).toEqual({ branches: [] });
  expect(fetch).toHaveBeenCalledWith("https://pos.test/api-pos/integrations/hrms/branches", expect.objectContaining({ method: "GET", headers: expect.objectContaining({ Authorization: "Bearer secret-key-for-tests-only-0123456789" }) }));
});

it("makes one attempt only: a 5xx is not retried, so the screen never waits for a sleeping POS", async () => {
  const { api, fetch } = client(() => new Response("down", { status: 503 }));
  await expect(api.branches()).rejects.toMatchObject({ reason: "unreachable" });
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("types a rejected key and a missing setting, and never puts the key in the error", async () => {
  const { api } = client(() => new Response("no", { status: 401 }));
  const error = (await api.branches().catch((e: unknown) => e)) as PosReadError;
  expect(error).toMatchObject({ reason: "key-rejected" });
  expect(JSON.stringify([error.message, error.problems])).not.toContain("secret-key");
  await expect(posApiClient({ settings: () => null }).branches()).rejects.toMatchObject({ reason: "not-configured" });
});
