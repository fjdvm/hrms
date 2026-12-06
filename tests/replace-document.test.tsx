// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ReplaceDocument } from "@/components/employees/replace-document";

const requestDocumentReplacement = vi.fn();
const confirmDocumentReplacement = vi.fn();
const putWithProgress = vi.fn();
vi.mock("@/app/(hrms)/employee-information/[id]/actions", () => ({
  requestDocumentReplacement: (...args: unknown[]) => requestDocumentReplacement(...args),
  confirmDocumentReplacement: (...args: unknown[]) => confirmDocumentReplacement(...args),
}));
vi.mock("@/lib/loading-bar/upload", () => ({ putWithProgress: (...args: unknown[]) => putWithProgress(...args) }));

beforeEach(() => {
  requestDocumentReplacement.mockResolvedValue({ fileId: "new-file", uploadUrl: "https://upload.test/put" });
  confirmDocumentReplacement.mockResolvedValue({});
  putWithProgress.mockResolvedValue({ ok: true, status: 200 });
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

const user = userEvent.setup({ applyAccept: false });
const pdf = new File(["%PDF"], "NBI new.pdf", { type: "application/pdf" });
async function open() {
  render(<ReplaceDocument employeeId={7} type="nbi" label="NBI clearance" fileName="NBI old.pdf" employeeName="Maria Santos" />);
  await user.click(screen.getByRole("button", { name: "Replace NBI clearance" }));
}
const submit = () => user.click(screen.getByRole("button", { name: "Replace file", hidden: false }));

it("shows the current file and says the old one stays for staff only", async () => {
  await open();
  expect(screen.getByText("NBI old.pdf")).toBeTruthy();
  expect(screen.getByRole("note").textContent).toContain("staff only");
  expect((screen.getAllByRole("button", { name: "Replace file" }).at(-1) as HTMLButtonElement).disabled).toBe(true);
});

it("uploads in order: address, bytes, confirm", async () => {
  await open();
  await user.upload(screen.getByLabelText(/New file/), pdf);
  await submit();
  expect(requestDocumentReplacement).toHaveBeenCalledWith(7, "nbi", { filename: "NBI new.pdf", contentType: "application/pdf", size: 4 });
  expect(putWithProgress).toHaveBeenCalledWith("https://upload.test/put", pdf, { contentType: "application/pdf" });
  expect(confirmDocumentReplacement).toHaveBeenCalledWith(7, "nbi", "new-file");
  expect(requestDocumentReplacement.mock.invocationCallOrder[0]).toBeLessThan(putWithProgress.mock.invocationCallOrder[0]);
  expect(putWithProgress.mock.invocationCallOrder[0]).toBeLessThan(confirmDocumentReplacement.mock.invocationCallOrder[0]);
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("refuses a file type that is not allowed, before anything is sent", async () => {
  await open();
  await user.upload(screen.getByLabelText(/New file/), new File(["x"], "notes.zip", { type: "application/zip" }));
  expect(screen.getByRole("alert").textContent).toBe("Attach a PDF or an image (PNG, JPEG or WebP).");
  expect(requestDocumentReplacement).not.toHaveBeenCalled();
});

it("shows why it failed and never confirms when the bytes did not arrive", async () => {
  putWithProgress.mockResolvedValue({ ok: false, status: 500 });
  await open();
  await user.upload(screen.getByLabelText(/New file/), pdf);
  await submit();
  expect((await screen.findByRole("alert")).textContent).toBe("The upload did not finish.");
  expect(confirmDocumentReplacement).not.toHaveBeenCalled();
});

it("shows the server's reason when the upload cannot start", async () => {
  requestDocumentReplacement.mockResolvedValue({ error: "HRMS could not reach the Portal or database. Please try again in a moment." });
  await open();
  await user.upload(screen.getByLabelText(/New file/), pdf);
  await submit();
  expect((await screen.findByRole("alert")).textContent).toContain("could not reach the Portal");
  expect(putWithProgress).not.toHaveBeenCalled();
});
