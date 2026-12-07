import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { gatewayMaterialFiles } from "@/lib/training-material-files";
import { UploadRefused, refusalFor, refusalMessage, rejectionReasons, scannerBusyMessage, uploadRejectedFallback } from "@/lib/upload-rejection";

const reply = (status: number, body: unknown) => new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
const confirmWith = (status: number, body: unknown) => {
  vi.stubGlobal("fetch", vi.fn(async () => reply(status, body)));
  return gatewayMaterialFiles().confirm("file-1");
};
const refusalOf = (run: Promise<unknown>) => run.then(() => undefined, (error) => error);

beforeEach(() => {
  vi.stubEnv("API_GATEWAY_URL", "https://gateway.test");
  vi.stubEnv("API_GATEWAY_CALLER_KEY", "caller-key");
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const reasons = ["type-mismatch", "malware", "unsafe-pdf", "encrypted-pdf", "unsafe-office-file", "not-text", "unreadable-image", "image-too-large"];

it("knows every reason file-storage can give, each with its own plain message", () => {
  expect([...rejectionReasons].sort()).toEqual([...reasons].sort());
  const messages = reasons.map((reason) => refusalFor(422, reason)!.message);
  expect(new Set(messages).size).toBe(reasons.length);
  for (const message of messages) expect(message).not.toBe(uploadRejectedFallback);
});

it.each(reasons)("shows the plain message for a 422 %s, and does not retry it", async (reason) => {
  const error = await refusalOf(confirmWith(422, { error: "upload rejected", reason }));
  expect(error).toBeInstanceOf(UploadRefused);
  expect(error.message).toBe(refusalFor(422, reason)!.message);
  expect(error.retryable).toBe(false);
});

it("asks Staff to try again when the scanner is unavailable, and says the file is still chosen", async () => {
  const error = await refusalOf(confirmWith(503, { error: "scanner unavailable", reason: "scanner-unavailable" }));
  expect(error).toBeInstanceOf(UploadRefused);
  expect(error.message).toBe(scannerBusyMessage);
  expect(error.message).toMatch(/try again/i);
  expect(error.message).toMatch(/still chosen/i);
  expect(error.retryable).toBe(true);
});

it("falls back to a general message for a 422 with an unknown, missing or non-JSON reason", async () => {
  for (const body of [{ reason: "something-new" }, { error: "x" }, "<html>bad gateway</html>", { reason: 7 }]) {
    const error = await refusalOf(confirmWith(422, body));
    expect(error).toBeInstanceOf(UploadRefused);
    expect(error.message).toBe(uploadRejectedFallback);
  }
});

it("never puts the raw reason, a signature name or the file name on screen", async () => {
  const body = { error: "Eicar-Test-Signature found in tax-return.pdf", reason: "malware", signature: "Win.Test.EICAR_HDB-1", filename: "tax-return.pdf" };
  const error = await refusalOf(confirmWith(422, body));
  for (const leak of ["Eicar", "EICAR", "tax-return", "malware", "signature"]) expect(error.message).not.toContain(leak);
  expect(refusalMessage(error)).toBe(error.message);
});

it("treats any other failure as an ordinary error whose text is never shown", async () => {
  for (const [status, body] of [[500, { error: "boom" }], [503, { error: "down" }], [404, { error: "not found" }], [503, "not json"]] as const) {
    const error = await refusalOf(confirmWith(status, body));
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(UploadRefused);
    expect(refusalMessage(error)).toBeUndefined();
  }
});

it("confirms quietly when file-storage accepts the file, and can confirm the same file again after a 503", async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(reply(503, { error: "scanner unavailable", reason: "scanner-unavailable" }))
    .mockResolvedValueOnce(reply(200, { id: "file-1" }));
  vi.stubGlobal("fetch", fetchMock);
  const files = gatewayMaterialFiles();
  expect(await refusalOf(files.confirm("file-1"))).toBeInstanceOf(UploadRefused);
  await expect(files.confirm("file-1")).resolves.toBeUndefined();
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(["https://gateway.test/files/file-1/confirm", "https://gateway.test/files/file-1/confirm"]);
});
