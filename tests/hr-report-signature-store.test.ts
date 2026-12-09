import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SIGNATURE_MAX_BYTES, SignatureRefused, signatureStore } from "@/lib/hr-report/signature-store";
import type { MaterialFiles } from "@/lib/training-material-files";

let db: PGlite;
const removed: string[] = [];
const files: MaterialFiles = {
  requestUpload: vi.fn(async () => ({ fileId: "file-new", uploadUrl: "https://files.test/put" })),
  confirm: vi.fn(async () => undefined),
  remove: vi.fn(async (id: string) => { removed.push(id); }),
  viewUrl: vi.fn(async (id: string) => `https://files.test/view/${id}`),
};
const store = () => signatureStore(db as never, files);

beforeEach(async () => {
  removed.length = 0;
  db = new PGlite();
  await db.exec(await readFile(new URL("../migrations/0082-staff-signatures.sql", import.meta.url), "utf8"));
});
afterEach(async () => { await db.close(); vi.clearAllMocks(); });

it("refuses a type or size that is not allowed before asking file-storage for anything", async () => {
  await expect(store().begin({ contentType: "application/pdf", size: 1000 })).rejects.toBeInstanceOf(SignatureRefused);
  await expect(store().begin({ contentType: "image/png", size: SIGNATURE_MAX_BYTES + 1 })).rejects.toBeInstanceOf(SignatureRefused);
  await expect(store().begin({ contentType: "image/png", size: 0 })).rejects.toBeInstanceOf(SignatureRefused);
  expect(files.requestUpload).not.toHaveBeenCalled();
  await expect(store().begin({ contentType: "image/webp", size: SIGNATURE_MAX_BYTES })).resolves.toMatchObject({ fileId: "file-new" });
});

it("keeps one signature per Staff member and deletes the old File when it is replaced", async () => {
  await store().commit("ada", "file-1");
  await store().commit("ada", "file-2");
  await store().commit("bea", "file-3");
  expect(removed).toEqual(["file-1"]);
  expect((await db.query("SELECT staff_id FROM hrms_staff_signatures ORDER BY staff_id")).rows).toHaveLength(2);
  expect(await store().view("ada")).toBe("https://files.test/view/file-2");
  expect(await store().view("nobody")).toBeNull();
});

it("deletes the File before the row, so a failed delete leaves the row to retry", async () => {
  await store().commit("ada", "file-1");
  (files.remove as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("down"));
  await expect(store().remove("ada")).rejects.toThrow("down");
  expect(await store().view("ada")).not.toBeNull();
  await store().remove("ada");
  expect(await store().view("ada")).toBeNull();
});
