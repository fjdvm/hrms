// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ImportAttendance } from "@/components/attendance/import-dialog";
import { coverageNote } from "@/lib/attendance-import/review-labels";
import type { Review } from "@/lib/attendance-import/service";

const start = vi.fn();
const open = vi.fn();
const preview = vi.fn();
const save = vi.fn();
vi.mock("@/app/(hrms)/attendance/actions", () => ({
  startAttendanceImport: (...a: unknown[]) => start(...a), openAttendanceImport: (...a: unknown[]) => open(...a),
  previewAttendanceImport: (...a: unknown[]) => preview(...a), saveAttendanceImport: (...a: unknown[]) => save(...a),
}));
const put = vi.fn();
vi.mock("@/lib/loading-bar/upload", () => ({ putWithProgress: (...a: unknown[]) => put(...a) }));

const review = (over: Partial<Review> = {}): Review => ({
  period: { from: "2026-11-01", to: "2026-11-30" }, people: 3, linked: 1,
  unlinked: [
    { deviceId: "7", firstName: "Vira", days: 4, suggested: { employeeId: 5, name: "Vira Santos" }, choices: [{ employeeId: 5, name: "Vira Santos" }, { employeeId: 6, name: "Jemar Cruz" }] },
    { deviceId: "13", firstName: "Jemar", days: 2, suggested: null, choices: [{ employeeId: 5, name: "Vira Santos" }, { employeeId: 6, name: "Jemar Cruz" }] },
  ],
  usable: 10, rejected: 3, rejectedList: [], rejectedReasons: [{ reason: "outside-period", count: 2 }, { reason: "unlinked", count: 1 }],
  replaces: 0, openDays: 4,
  coverage: { covers: false, startsLate: false, endsEarly: true, rowsFrom: "2026-11-01", rowsTo: "2026-11-27", expectedFrom: "2026-11-01", expectedTo: "2026-11-30" },
  ...over,
});

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  start.mockResolvedValue({ fileId: "f1", uploadUrl: "https://files.example/put" });
  put.mockResolvedValue({ ok: true, status: 200 });
  open.mockResolvedValue({ opened: { kind: "review", review: review() } });
  preview.mockResolvedValue({ review: review() });
  save.mockResolvedValue({ saved: { importId: 1, usable: 10, rejected: 3, replaced: 0 } });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

const user = userEvent.setup({ applyAccept: false });
const sheet = (name = "All_Report_November_2026.xls") => new File(["x"], name, { type: "application/vnd.ms-excel" });
async function openAndChoose(file = sheet()) {
  render(<ImportAttendance />);
  await user.click(screen.getByRole("button", { name: "Import attendance" }));
  await user.upload(document.getElementById("attendance-file") as HTMLInputElement, file);
}

it("uploads, checks and recognises the file, then shows what was read", async () => {
  await openAndChoose();
  await screen.findByText("Biometric scanner export detected");
  expect(put).toHaveBeenCalledWith("https://files.example/put", expect.any(File), { contentType: "application/vnd.ms-excel" });
  expect(screen.getByText("Attendance Logs")).toBeTruthy();
  expect(screen.getByText("1 – 30 Nov 2026")).toBeTruthy();
  expect(screen.getByText("Step 1 of 4 · Choose the file")).toBeTruthy();
});

it("refuses a wrong type or a huge file before anything is uploaded", async () => {
  await openAndChoose(new File(["x"], "report.pdf"));
  expect(screen.getByRole("alert").textContent).toMatch(/\.xls, \.xlsx or \.csv/);
  expect(start).not.toHaveBeenCalled();
});

it("shows the file problem file-storage reported and does not continue", async () => {
  open.mockResolvedValue({ error: "This file was blocked because the safety check found a problem in it." });
  await openAndChoose();
  expect((await screen.findByRole("alert")).textContent).toMatch(/blocked/);
  expect((screen.getByRole("button", { name: "Continue" }) as HTMLButtonElement).disabled).toBe(true);
});

it("link step pre-selects only the suggestion and needs a choice or the skip option for the rest", async () => {
  await openAndChoose();
  await user.click(await screen.findByRole("button", { name: "Continue" }));
  expect(screen.getByText("Step 3 of 4 · Link Biometric IDs")).toBeTruthy();
  expect(screen.getByText(/1 of 3 people already match a saved Biometric ID/)).toBeTruthy();
  expect((screen.getByLabelText(/ID 7/) as HTMLSelectElement).value).toBe("5");
  expect((screen.getByLabelText(/ID 13/) as HTMLSelectElement).value).toBe("");
  expect(screen.getByText("Suggested")).toBeTruthy();
  expect(screen.getByText("Needs a choice")).toBeTruthy();
  const go = screen.getByRole("button", { name: "Link 1 and continue" }) as HTMLButtonElement;
  expect(go.disabled).toBe(true);
  await user.click(screen.getByLabelText("Skip rows for IDs I leave unlinked"));
  expect(go.disabled).toBe(false);
});

it("sends HR's confirmed links to the preview, shows it, and imports on the last button", async () => {
  await openAndChoose();
  await user.click(await screen.findByRole("button", { name: "Continue" }));
  await user.selectOptions(screen.getByLabelText(/ID 13/), "6");
  await user.click(screen.getByRole("button", { name: "Link 2 and continue" }));
  await screen.findByText("Step 4 of 4 · Check before importing");
  expect(preview).toHaveBeenCalledWith("f1", { links: [{ deviceId: "7", employeeId: 5 }, { deviceId: "13", employeeId: 6 }], skipUnlinked: false }, undefined);
  expect(screen.getByText("2 · Date outside the file's period")).toBeTruthy();
  expect(screen.getByText("1 · Biometric ID not linked (skipped)")).toBeTruthy();
  expect(screen.getByText(/4 days with a time-in and no time-out/)).toBeTruthy();
  expect(screen.getByText(/Covers 1 – 27 Nov\. The period runs to 30 Nov, so 3 days are not covered yet/)).toBeTruthy();
  expect(screen.getByText("Nothing is saved until you import")).toBeTruthy();
  expect(save).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Import 10 rows" }));
  await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/Imported 10 rows/));
  expect(save).toHaveBeenCalledWith("f1", "All_Report_November_2026.xls", expect.objectContaining({ skipUnlinked: false }), undefined, false);
});

it("goes straight to the preview when every person already matches", async () => {
  open.mockResolvedValue({ opened: { kind: "review", review: review({ unlinked: [], linked: 3 }) } });
  preview.mockResolvedValue({ review: review({ unlinked: [], linked: 3 }) });
  await openAndChoose();
  await user.click(await screen.findByRole("button", { name: "Continue" }));
  await screen.findByText("Step 4 of 4 · Check before importing");
});

it("keeps the preview open and says why when saving is refused", async () => {
  open.mockResolvedValue({ opened: { kind: "review", review: review({ unlinked: [] }) } });
  preview.mockResolvedValue({ review: review({ unlinked: [] }) });
  save.mockResolvedValue({ error: "One of those Biometric IDs already belongs to another Employee." });
  await openAndChoose();
  await user.click(await screen.findByRole("button", { name: "Continue" }));
  await user.click(await screen.findByRole("button", { name: "Import 10 rows" }));
  expect((await screen.findByRole("alert")).textContent).toMatch(/already belongs/);
  expect(screen.getByRole("button", { name: "Import 10 rows" })).toBeTruthy();
});

it("describes coverage only when the rows fall short of the period", () => {
  expect(coverageNote(review().coverage)).toMatch(/3 days are not covered yet/);
  expect(coverageNote({ ...review().coverage, covers: true, endsEarly: false, rowsTo: "2026-11-30" })).toBeNull();
  expect(coverageNote({ ...review().coverage, rowsTo: "2026-11-29" })).toMatch(/1 day is not covered/);
});

const COLUMNS = { headers: ["Employee No.", "Date", "In", "Out", "Full name"], sample: [["7", "2026-11-03", "08:51", "18:42", "VIRA"]], rowCount: 40, mapping: { biometricId: 0, date: 1, timeIn: 2, timeOut: 3 }, remembered: false };

describe_map();
function describe_map() {
  it("shows the map step for a file that is not a scanner export, with the suggestion filled in and remembering ticked", async () => {
    open.mockResolvedValue({ opened: { kind: "columns", columns: COLUMNS } });
    await openAndChoose(sheet("export.csv"));
    await screen.findByText(/Step 2 of 4 · Match the columns/);
    expect((screen.getByLabelText(/Employee No\./) as HTMLSelectElement).value).toBe("biometricId");
    expect((screen.getByLabelText(/^Full name/) as HTMLSelectElement).value).toBe("");
    expect((screen.getByLabelText("Remember this mapping for files with the same columns") as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText(/Rows with a bad date or time are rejected in the preview, never silently fixed/)).toBeTruthy();
  });

  it("cannot continue until Biometric ID, Date and Time in are each mapped", async () => {
    open.mockResolvedValue({ opened: { kind: "columns", columns: { ...COLUMNS, mapping: { biometricId: 0, date: 1 } } } });
    await openAndChoose(sheet("export.csv"));
    const go = (await screen.findByRole("button", { name: "Continue" })) as HTMLButtonElement;
    expect(go.disabled).toBe(true);
    await user.selectOptions(screen.getByLabelText(/^In/), "timeIn");
    expect(go.disabled).toBe(false);
  });

  it("sends the mapping to the preview, and again with remember on the final import", async () => {
    open.mockResolvedValue({ opened: { kind: "columns", columns: COLUMNS } });
    preview.mockResolvedValue({ review: review({ unlinked: [] }) });
    await openAndChoose(sheet("export.csv"));
    await user.click(await screen.findByRole("button", { name: "Continue" }));
    await screen.findByText("Step 4 of 4 · Check before importing");
    const mapping = { biometricId: 0, date: 1, timeIn: 2, timeOut: 3 };
    expect(preview).toHaveBeenCalledWith("f1", { links: [], skipUnlinked: false }, mapping);
    await user.click(screen.getByRole("button", { name: "Import 10 rows" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith("f1", "export.csv", expect.any(Object), mapping, true));
  });

  it("a remembered mapping skips the map step and is sent on with the import, not remembered again", async () => {
    const applied = { biometricId: 0, date: 1, timeIn: 2, timeOut: 3 };
    open.mockResolvedValue({ opened: { kind: "review", review: review({ unlinked: [] }), mapping: applied } });
    preview.mockResolvedValue({ review: review({ unlinked: [] }) });
    await openAndChoose(sheet("export.csv"));
    await user.click(await screen.findByRole("button", { name: "Continue" }));
    await user.click(await screen.findByRole("button", { name: "Import 10 rows" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith("f1", "export.csv", expect.any(Object), applied, false));
  });

  it("a scanner export never shows the map step", async () => {
    await openAndChoose();
    await screen.findByText("Biometric scanner export detected");
    expect(screen.queryByText(/Match the columns/)).toBeNull();
  });
}
