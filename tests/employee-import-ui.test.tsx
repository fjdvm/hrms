// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ImportEmployees } from "@/components/employees/import/import-dialog";
import { groupReasons } from "@/components/employees/import/preview-step";
import { mappingFromUses, usesFromMapping } from "@/components/employees/import/map-step";
import type { EmployeeMapping } from "@/lib/employee-import/columns";
import type { ColumnsStep, ImportResult, Preview } from "@/lib/employee-import/service";

const start = vi.fn();
const open = vi.fn();
const preview = vi.fn();
const save = vi.fn();
vi.mock("@/app/(hrms)/employee-information/import-actions", () => ({
  startEmployeeImport: (...a: unknown[]) => start(...a), openEmployeeImport: (...a: unknown[]) => open(...a),
  previewEmployeeImport: (...a: unknown[]) => preview(...a), saveEmployeeImport: (...a: unknown[]) => save(...a),
}));
const put = vi.fn();
vi.mock("@/lib/loading-bar/upload", () => ({ putWithProgress: (...a: unknown[]) => put(...a) }));

const KEYS = ["employeeNumber", "firstName", "middleName", "lastName", "email", "phone", "branch", "position", "status", "startDate", "probationEndDate", "biometricId", "shift"] as const;
const TEMPLATE = Object.fromEntries(KEYS.map((key, index) => [key, index])) as EmployeeMapping;
const makePreview = (over: Partial<Preview> = {}): Preview => ({
  rowsInFile: 50, ready: 45, rejected: 5, withoutBiometricId: 2, more: 0,
  rejections: [
    { rowNumber: 3, reasons: ["Already exists."] }, { rowNumber: 4, reasons: ["Already exists."] },
    { rowNumber: 9, reasons: ["Branch is not one HRMS has. Allowed: Cainta, Marikina."] },
    { rowNumber: 12, reasons: ["Start date must be a real date written as YYYY-MM-DD."] },
    { rowNumber: 20, reasons: ["This Biometric ID appears more than once in the file."] },
  ],
  ...over,
});
const result = (over: Partial<ImportResult> = {}): ImportResult => ({ created: 45, rejected: 5, withoutBiometricId: 2, rejectedFile: "AAAA", ...over });

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  start.mockResolvedValue({ fileId: "f1", uploadUrl: "https://files.example/put" });
  put.mockResolvedValue({ ok: true, status: 200 });
  open.mockResolvedValue({ opened: { kind: "preview", preview: makePreview(), mapping: TEMPLATE } });
  preview.mockResolvedValue({ preview: makePreview() });
  save.mockResolvedValue({ result: result() });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

const user = userEvent.setup({ applyAccept: false });
const sheet = (name = "Employees_to_import.xlsx") => new File(["x"], name, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
async function openAndChoose(file = sheet()) {
  render(<ImportEmployees />);
  await user.click(screen.getByRole("button", { name: "Import employees" }));
  await user.upload(document.getElementById("employee-import-file") as HTMLInputElement, file);
}

describe("step 1, the file", () => {
  it("uploads, checks and recognises the template, then shows what was read, with the template download", async () => {
    await openAndChoose();
    await screen.findByText("Employee template detected");
    expect(put).toHaveBeenCalledWith("https://files.example/put", expect.any(File), { contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    expect(screen.getByText("Rows in the file")).toBeTruthy();
    expect(screen.getByText("13 of 13")).toBeTruthy();
    expect(screen.getByText("Step 1 of 4 · Choose the file")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Download template" }).getAttribute("href")).toBe("/api/employees/import/template");
  });

  it("refuses a wrong type before anything is uploaded", async () => {
    await openAndChoose(new File(["x"], "people.pdf"));
    expect(screen.getByRole("alert").textContent).toMatch(/\.xls, \.xlsx or \.csv/);
    expect(start).not.toHaveBeenCalled();
  });

  it("shows the file problem file-storage reported and cannot continue", async () => {
    open.mockResolvedValue({ error: "This file was blocked because the safety check found a problem in it." });
    await openAndChoose();
    expect((await screen.findByRole("alert")).textContent).toMatch(/blocked/);
    expect((screen.getByRole("button", { name: "Continue" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("says so when the upload did not finish", async () => {
    put.mockResolvedValue({ ok: false, status: 500 });
    await openAndChoose();
    expect((await screen.findByRole("alert")).textContent).toMatch(/upload did not finish/);
    expect(open).not.toHaveBeenCalled();
  });
});

describe("the preview and the result", () => {
  it("shows the counts and the rejected rows by reason, and creates only on the last button, labelled with the count", async () => {
    await openAndChoose();
    await user.click(await screen.findByRole("button", { name: "Continue" }));
    expect(screen.getByText("Step 3 of 4 · Check before creating")).toBeTruthy();
    expect(preview).not.toHaveBeenCalled();
    for (const label of ["Rows in the file", "Ready to create", "Rejected", "No Biometric ID"]) expect(screen.getByText(label)).toBeTruthy();
    expect(screen.getByText("Rejected rows (5)")).toBeTruthy();
    expect(screen.getByText("2 · Already exists.")).toBeTruthy();
    expect(screen.getByText("1 · Branch is not one HRMS has. Allowed: Cainta, Marikina.")).toBeTruthy();
    expect(screen.getByText(/45 Employees show “Account not set up”/)).toBeTruthy();
    expect(screen.getByText("Nothing is created until you confirm")).toBeTruthy();
    expect(save).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Create 45 Employees" }));
    await screen.findByText("Step 4 of 4 · Done");
    expect(save).toHaveBeenCalledWith("f1", TEMPLATE, false);
    expect(screen.getByText("Biometric IDs linked").nextSibling?.textContent).toBe("43");
    expect(screen.getByText("Rows to fix (5)")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Download rejected rows" })).toBeTruthy();
    expect(screen.getByText(/Attendance imports now match these people by their Biometric ID/)).toBeTruthy();
  });

  it("goes back to the file from the preview", async () => {
    await openAndChoose();
    await user.click(await screen.findByRole("button", { name: "Continue" }));
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByText("Step 1 of 4 · Choose the file")).toBeTruthy();
  });

  it("says when more rejected rows exist than the list shows", async () => {
    open.mockResolvedValue({ opened: { kind: "preview", preview: makePreview({ rejected: 105, more: 5 }), mapping: TEMPLATE } });
    await openAndChoose();
    await user.click(await screen.findByRole("button", { name: "Continue" }));
    expect(screen.getByText(/5 more rejected rows are not listed here/)).toBeTruthy();
  });

  it("cannot create when no row is ready, and says what to do", async () => {
    open.mockResolvedValue({ opened: { kind: "preview", preview: makePreview({ ready: 0, rejected: 50, withoutBiometricId: 0 }), mapping: TEMPLATE } });
    await openAndChoose();
    await user.click(await screen.findByRole("button", { name: "Continue" }));
    expect((screen.getByRole("button", { name: "Create 0 Employees" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole("alert").textContent).toMatch(/No row can be created/);
  });

  it("keeps the preview open and says why when creating is refused", async () => {
    save.mockResolvedValue({ error: "No rows in this file can be created, so nothing was saved." });
    await openAndChoose();
    await user.click(await screen.findByRole("button", { name: "Continue" }));
    await user.click(screen.getByRole("button", { name: "Create 45 Employees" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/nothing was saved/);
    expect(screen.getByRole("button", { name: "Create 45 Employees" })).toBeTruthy();
  });

  it("offers no rejected-rows download when nothing was rejected, and uses the singular for one person", async () => {
    open.mockResolvedValue({ opened: { kind: "preview", preview: makePreview({ ready: 1, rejected: 0, rejections: [], withoutBiometricId: 0, rowsInFile: 1 }), mapping: TEMPLATE } });
    save.mockResolvedValue({ result: result({ created: 1, rejected: 0, withoutBiometricId: 0, rejectedFile: null }) });
    await openAndChoose();
    await user.click(await screen.findByRole("button", { name: "Continue" }));
    expect(screen.queryByText(/Rejected rows \(/)).toBeNull();
    await user.click(screen.getByRole("button", { name: "Create 1 Employee" }));
    await screen.findByText("Step 4 of 4 · Done");
    expect(screen.queryByRole("button", { name: "Download rejected rows" })).toBeNull();
    expect(screen.queryByText(/Rows to fix/)).toBeNull();
  });
});

describe("step 2, the columns", () => {
  const COLUMNS: ColumnsStep = {
    headers: ["Emp No.", "Given Name", "Surname", "E-mail", "Store", "Job Title", "Employment Status", "Date Hired", "Schedule", "Notes"],
    sample: [["E1", "Maria", "Santos", "m@example.test", "Cainta", "Cashier", "Regular", "2024-01-15", "Mon-Sat", "x"]], rowCount: 40, remembered: false,
    mapping: { ...Object.fromEntries(KEYS.map((key) => [key, null])), employeeNumber: 0, firstName: 1, lastName: 2, email: 3, branch: 4, position: 5, status: 6, startDate: 7, shift: 8 } as EmployeeMapping,
  };

  it("is shown only when the headings differ, with the suggestion filled in and remembering ticked", async () => {
    open.mockResolvedValue({ opened: { kind: "columns", columns: COLUMNS } });
    await openAndChoose(sheet("people.csv"));
    await screen.findByText(/Step 2 of 4 · Match the columns/);
    expect((screen.getByLabelText(/^Emp No\./) as HTMLSelectElement).value).toBe("employeeNumber");
    expect((screen.getByLabelText(/^Notes/) as HTMLSelectElement).value).toBe("");
    expect((screen.getByLabelText("Remember this mapping for files with the same columns") as HTMLInputElement).checked).toBe(true);
  });

  it("cannot continue until every required column is matched", async () => {
    open.mockResolvedValue({ opened: { kind: "columns", columns: { ...COLUMNS, mapping: { ...COLUMNS.mapping, shift: null } } } });
    await openAndChoose(sheet("people.csv"));
    const go = (await screen.findByRole("button", { name: "Continue" })) as HTMLButtonElement;
    expect(go.disabled).toBe(true);
    await user.selectOptions(screen.getByLabelText(/^Schedule/), "shift");
    expect(go.disabled).toBe(false);
  });

  it("sends the mapping to the preview, then again with remember on the final create", async () => {
    open.mockResolvedValue({ opened: { kind: "columns", columns: COLUMNS } });
    await openAndChoose(sheet("people.csv"));
    await user.click(await screen.findByRole("button", { name: "Continue" }));
    await screen.findByText("Step 3 of 4 · Check before creating");
    expect(preview).toHaveBeenCalledWith("f1", COLUMNS.mapping);
    await user.click(screen.getByRole("button", { name: "Create 45 Employees" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith("f1", COLUMNS.mapping, true));
  });

  it("a template file never shows the map step", async () => {
    await openAndChoose();
    await screen.findByText("Employee template detected");
    expect(screen.queryByText(/Match the columns/)).toBeNull();
  });
});

describe("helpers", () => {
  it("groups rejection reasons, most common first", () => {
    expect(groupReasons(makePreview().rejections)[0]).toEqual({ reason: "Already exists.", count: 2 });
    expect(groupReasons([])).toEqual([]);
  });

  it("round-trips a mapping through the per-column picks and refuses one with a required column missing", () => {
    const uses = usesFromMapping(13, TEMPLATE);
    expect(uses[0]).toBe("employeeNumber");
    expect(mappingFromUses(uses)).toEqual(TEMPLATE);
    expect(mappingFromUses(uses.map((use) => (use === "email" ? "" : use)))).toBeNull();
  });

  it("builds a square dialog: no rounded container classes in the import components", async () => {
    const { readdirSync, readFileSync } = await import("node:fs");
    const dir = "components/employees/import";
    for (const name of readdirSync(dir)) {
      const text = readFileSync(`${dir}/${name}`, "utf8").replace(/rounded-none|sm:rounded-none|rounded-lg px-\[16px\]|rounded-full|rounded-lg bg-\[#5b2182\]/g, "");
      expect(text, name).not.toMatch(/rounded/);
    }
  });
});
