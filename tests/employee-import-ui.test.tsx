// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ImportEmployees } from "@/components/employees/import-employees-dialog";
import type { Preview } from "@/lib/employee-import/service";

const start = vi.fn();
const open = vi.fn();
const confirm = vi.fn();
const previewCall = vi.fn();
vi.mock("@/app/(hrms)/employee-information/import-actions", () => ({
  startEmployeeImport: (...a: unknown[]) => start(...a), openEmployeeImport: (...a: unknown[]) => open(...a), previewEmployeeImport: (...a: unknown[]) => previewCall(...a), confirmEmployeeImport: (...a: unknown[]) => confirm(...a),
}));
const put = vi.fn();
vi.mock("@/lib/loading-bar/upload", () => ({ putWithProgress: (...a: unknown[]) => put(...a) }));

const preview = (over: Partial<Preview> = {}): Preview => ({
  total: 50, ready: 45, rejected: 5, withoutBiometricId: 2,
  rejectedList: [
    { line: 3, reason: "Already exists" }, { line: 9, reason: "Already exists" },
    { line: 12, reason: "Branch must be one of: Main kitchen, Cainta branch." }, { line: 20, reason: "Start date must be a real date written like 2026-03-16." },
    { line: 31, reason: "Biometric ID appears twice in the file." },
  ], rejectedRows: [{ line: 3, reason: "Already exists", values: { employeeNumber: "BR-1" } as never }], ...over,
});

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  start.mockResolvedValue({ fileId: "f1", uploadUrl: "https://files.example/put" });
  put.mockResolvedValue({ ok: true, status: 200 });
  open.mockResolvedValue({ opened: { kind: "preview", preview: preview() } });
  confirm.mockResolvedValue({ result: { created: 45, rejected: 5, total: 50, withoutBiometricId: 2, rejectedRows: preview().rejectedRows } });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

const user = userEvent.setup({ applyAccept: false });
const sheet = (name = "Employees_to_import.xlsx") => new File(["x"], name, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
async function openAndChoose(file = sheet()) {
  render(<ImportEmployees />);
  await user.click(screen.getByRole("button", { name: "Import employees" }));
  await user.upload(document.getElementById("employee-import-file") as HTMLInputElement, file);
}

it("uploads, checks and reads the file, then shows what was found before anything is created", async () => {
  await openAndChoose();
  expect(await screen.findByText("Employee template detected")).toBeTruthy();
  expect(start).toHaveBeenCalledWith({ fileName: "Employees_to_import.xlsx", size: 1 });
  expect(put).toHaveBeenCalledOnce();
  expect(screen.getByText("Rows in the file").nextSibling?.textContent).toBe("50");
  expect(screen.getByText("Columns matched").nextSibling?.textContent).toBe("13 of 13");
  expect(confirm).not.toHaveBeenCalled();
});

it("previews the counts, each rejection reason, and a button that carries the number", async () => {
  await openAndChoose();
  await user.click(await screen.findByRole("button", { name: "Continue" }));
  expect(screen.getByText("Step 2 of 3 · Check before creating")).toBeTruthy();
  for (const [label, value] of [["Rows in the file", "50"], ["Ready to create", "45"], ["Rejected", "5"], ["No Biometric ID", "2"]]) expect(screen.getByText(label).nextSibling?.textContent).toBe(value);
  expect(screen.getByText(/Rejected rows \(5\)/)).toBeTruthy();
  expect(screen.getByText(/2 · Already exists/)).toBeTruthy();
  expect(screen.getByText(/Branch must be one of: Main kitchen, Cainta branch\./)).toBeTruthy();
  expect(screen.getByText(/45 Employees show “Account not set up”/)).toBeTruthy();
  expect(screen.getByText("Nothing is created until you confirm")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Create 45 Employees" })).toBeTruthy();
  expect(confirm).not.toHaveBeenCalled();
});

it("creates on confirm and shows the result", async () => {
  await openAndChoose();
  await user.click(await screen.findByRole("button", { name: "Continue" }));
  await user.click(screen.getByRole("button", { name: "Create 45 Employees" }));
  await waitFor(() => expect(screen.getByText("Step 3 of 3 · Done")).toBeTruthy());
  expect(confirm).toHaveBeenCalledWith("f1", undefined, false);
  for (const [label, value] of [["Created", "45"], ["Rejected", "5"], ["Biometric IDs linked", "43"], ["Account not set up", "45"]]) expect(screen.getByText(label).nextSibling?.textContent).toBe(value);
  expect(screen.getByRole("button", { name: "Done" })).toBeTruthy();
});

it("cannot create when no row is ready", async () => {
  open.mockResolvedValue({ opened: { kind: "preview", preview: preview({ ready: 0, rejected: 50 }) } });
  await openAndChoose();
  await user.click(await screen.findByRole("button", { name: "Continue" }));
  expect((screen.getByRole("button", { name: "Create 0 Employees" }) as HTMLButtonElement).disabled).toBe(true);
});

it("explains a file that is the wrong type or is refused, and stays on the first step", async () => {
  await openAndChoose(sheet("people.pdf"));
  expect((await screen.findByRole("alert")).textContent).toMatch(/\.xls, \.xlsx or \.csv/);
  expect(start).not.toHaveBeenCalled();
  open.mockResolvedValue({ error: "This file was blocked because the safety check found a problem in it. Nothing was imported." });
  await user.upload(document.getElementById("employee-import-file") as HTMLInputElement, sheet());
  expect((await screen.findByRole("alert")).textContent).toMatch(/blocked/);
  expect((screen.getByRole("button", { name: "Continue" }) as HTMLButtonElement).disabled).toBe(true);
});

it("goes back from the preview without losing the file, and keeps a failed confirm on the preview", async () => {
  confirm.mockResolvedValue({ error: "HRMS could not reach the Portal, file storage or the database. Nothing was imported. Please try again in a moment." });
  await openAndChoose();
  await user.click(await screen.findByRole("button", { name: "Continue" }));
  await user.click(screen.getByRole("button", { name: "Create 45 Employees" }));
  expect((await screen.findByRole("alert")).textContent).toMatch(/Nothing was imported/);
  expect(screen.getByRole("button", { name: "Create 45 Employees" })).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Back" }));
  expect(screen.getByText("Employee template detected")).toBeTruthy();
});

it("offers the template as a download on the first step only", async () => {
  render(<ImportEmployees />);
  await user.click(screen.getByRole("button", { name: "Import employees" }));
  const link = screen.getByRole("link", { name: "Download template" });
  expect(link.getAttribute("href")).toBe("/api/employees/import-template");
  expect(link.hasAttribute("download")).toBe(true);
  await user.upload(document.getElementById("employee-import-file") as HTMLInputElement, sheet());
  await screen.findByText("Employee template detected");
  await user.click(screen.getByRole("button", { name: "Continue" }));
  expect(screen.queryByRole("link", { name: "Download template" })).toBeNull();
});

it("offers the rejected rows in the preview and the result, and sends the rows held to the server for the file", async () => {
  const fetchMock = vi.fn().mockResolvedValue(({ ok: true, blob: async () => new Blob(["x"]) }));
  vi.stubGlobal("fetch", fetchMock);
  URL.createObjectURL = vi.fn(() => "blob:x"); URL.revokeObjectURL = vi.fn();
  await openAndChoose();
  await user.click(await screen.findByRole("button", { name: "Continue" }));
  await user.click(screen.getByRole("button", { name: "Download rejected rows" }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/employees/import-rejected", expect.objectContaining({ method: "POST" })));
  expect(JSON.parse(fetchMock.mock.calls[0][1].body).rows[0]).toMatchObject({ line: 3, reason: "Already exists" });
  await user.click(screen.getByRole("button", { name: "Create 45 Employees" }));
  await user.click(await screen.findByRole("button", { name: "Download rejected rows" }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
});

it("offers no rejected-rows download when nothing was rejected", async () => {
  open.mockResolvedValue({ opened: { kind: "preview", preview: preview({ rejected: 0, rejectedList: [], rejectedRows: [] }) } });
  await openAndChoose();
  await user.click(await screen.findByRole("button", { name: "Continue" }));
  expect(screen.queryByRole("button", { name: "Download rejected rows" })).toBeNull();
});

const OTHER = ["Emp No.", "Given name", "Surname", "E-mail", "Store", "Job title", "Employment status", "Date hired", "Remarks"];
const columnsStep = { kind: "columns", columns: { headers: OTHER, sample: [["E-1", "Ana", "Reyes", "a@x.test", "Cainta", "Cashier", "Regular", "2026-03-16", "n"]], rowCount: 1, mapping: { employeeNumber: 0, firstName: 1, lastName: 2, email: 3, branch: 4, position: 5, status: 6 } } };

it("shows the Map columns step for other headings, needs every required column, and previews through the mapping", async () => {
  open.mockResolvedValue({ opened: columnsStep });
  previewCall.mockResolvedValue({ preview: preview() });
  await openAndChoose();
  await screen.findByText(/Step 2 of 4 · Match the columns/);
  expect(screen.getAllByText("Employee number *").length).toBeGreaterThan(0);
  const next = screen.getByRole("button", { name: "Continue" }) as HTMLButtonElement;
  expect(next.disabled).toBe(true); // Start date is required and not mapped yet
  await user.selectOptions(document.getElementById("use-7") as HTMLSelectElement, "startDate");
  expect(next.disabled).toBe(false);
  await user.click(next);
  await screen.findByRole("button", { name: "Create 45 Employees" });
  expect(previewCall).toHaveBeenCalledWith("f1", { employeeNumber: 0, firstName: 1, middleName: -1, lastName: 2, email: 3, phone: -1, branch: 4, position: 5, status: 6, startDate: 7, probationEndDate: -1, biometricId: -1, shift: -1 });
  await user.click(screen.getByRole("button", { name: "Create 45 Employees" }));
  await waitFor(() => expect(confirm).toHaveBeenCalledWith("f1", expect.objectContaining({ startDate: 7 }), true));
});

it("goes straight to the preview, and never shows the step, for the template or a remembered mapping", async () => {
  await openAndChoose();
  expect(screen.queryByText(/Match the columns/)).toBeNull();
  await screen.findByText("Employee template detected");
});
