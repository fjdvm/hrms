// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ExportPayrollInputs } from "@/components/attendance/export-dialog";

const options = vi.fn();
const check = vi.fn();
vi.mock("@/app/(hrms)/attendance/payroll-actions", () => ({ payPeriodOptions: () => options(), checkPayPeriod: (...a: unknown[]) => check(...a) }));

const WARNING = "Attendance covers 16 – 27 Nov. 3 days have no import yet and show as no data, not as absences. 2 Employees have no attendance in the period and are listed at the end of the file.";
const fetchMock = vi.fn();
beforeEach(() => {
  options.mockResolvedValue({ options: [{ id: 5, label: "16 – 30 Nov 2026", start: "2026-11-16", end: "2026-11-30" }, { id: 4, label: "1 – 15 Nov 2026", start: "2026-11-01", end: "2026-11-15" }] });
  check.mockResolvedValue({ check: { label: "16 – 30 Nov 2026", warning: WARNING, employees: 16 } });
  fetchMock.mockResolvedValue(new Response("a,b", { headers: { "Content-Disposition": 'attachment; filename="payroll-inputs-2026-11-16-to-2026-11-30.xlsx"' } }));
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: () => undefined }));
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

const openIt = async () => { await userEvent.click(screen.getByRole("button", { name: "Export payroll inputs" })); await screen.findByText(WARNING); };

it("opens on the newest pay period, names it in the subtitle, and shows the coverage warning and the counts-only note", async () => {
  render(<ExportPayrollInputs />);
  await openIt();
  expect(screen.getByText("Pay period 16 – 30 Nov 2026")).toBeTruthy();
  expect(screen.getByText(/counts only: no pay rates, deductions or taxes/)).toBeTruthy();
  for (const item of ["Days present", "Absences", "Lates (count, minutes)", "Undertime (minutes)", "Approved leave", "Holidays", "Overtime hours"]) expect(screen.getByText(item)).toBeTruthy();
  expect((screen.getByRole("radio", { name: "Excel (.xlsx)" }) as HTMLInputElement).checked).toBe(true);
});

it("downloads the chosen period and format from the server, then closes", async () => {
  render(<ExportPayrollInputs />);
  await openIt();
  await userEvent.click(screen.getByRole("radio", { name: "CSV" }));
  await userEvent.click(screen.getByRole("button", { name: "Export" }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/attendance/payroll-inputs?period=5&format=csv", { cache: "no-store" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("keeps the dialog open and says nothing was exported when the server refuses", async () => {
  fetchMock.mockResolvedValue(new Response("{}", { status: 503 }));
  render(<ExportPayrollInputs />);
  await openIt();
  await userEvent.click(screen.getByRole("button", { name: "Export" }));
  expect((await screen.findByRole("alert")).textContent).toMatch(/Nothing was exported/);
  expect(screen.getByRole("dialog")).toBeTruthy();
});

it("says so when no pay period exists, and cannot export", async () => {
  options.mockResolvedValue({ options: [] });
  render(<ExportPayrollInputs />);
  await userEvent.click(screen.getByRole("button", { name: "Export payroll inputs" }));
  await screen.findByText(/No pay period exists yet/);
  expect((screen.getByRole("button", { name: "Export" }) as HTMLButtonElement).disabled).toBe(true);
});
