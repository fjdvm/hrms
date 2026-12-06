// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ResignationBanner } from "@/components/employees/resignation-banner";
import { activeResignation, describeResignationActivity, resignationHistory, resigningChip } from "@/lib/resignation-view";
import type { ResignationSummary } from "@/lib/resignation-terms";

const submitCancellation = vi.fn();
const submitLastDayChange = vi.fn();
vi.mock("@/app/(hrms)/employee-information/[id]/resignation-actions", () => ({
  requestResignationFile: vi.fn(), submitResignation: vi.fn(),
  submitCancellation: (...args: unknown[]) => submitCancellation(...args),
  submitLastDayChange: (...args: unknown[]) => submitLastDayChange(...args),
}));
vi.mock("@/lib/loading-bar/upload", () => ({ putWithProgress: vi.fn() }));

beforeEach(() => {
  submitCancellation.mockResolvedValue({});
  submitLastDayChange.mockResolvedValue({});
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

const user = userEvent.setup({ applyAccept: false });
const resignation = (over: Partial<ResignationSummary> = {}): ResignationSummary => ({
  id: "1", status: "Active", receivedOn: "2099-12-01", lastWorkingDay: "2099-12-31", lastDayChanges: 0, letterFileName: "Letter.pdf", letterUrl: "/x",
  emailEmployee: true, accessCutoff: null, recordedByName: "Hana HR", recordedAt: "2099-12-01 09:00:00+08",
  cancelRemark: null, cancelProofFileName: null, cancelProofUrl: null, cancelledByName: null, cancelledAt: null, ...over,
});
const banner = (today: string, over: Partial<ResignationSummary> = {}) =>
  render(<ResignationBanner employeeId={7} name="Ellaine Mae Torres" status="Regular" resignation={resignation(over)} today={today} canEdit />);

it("shows the state and both actions while cancelling is still open", () => {
  banner("2099-12-10");
  expect(screen.getByText("Resignation recorded · last working day 31 Dec 2099")).toBeTruthy();
  expect(screen.getByText(/Ellaine can cancel until 21 Dec/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Cancel resignation" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Change last working day" })).toBeTruthy();
});

it("hides Cancel after the cut-off but keeps Change until the last day", () => {
  banner("2099-12-22");
  expect(screen.queryByRole("button", { name: "Cancel resignation" })).toBeNull();
  expect(screen.getByRole("button", { name: "Change last working day" })).toBeTruthy();
});

it("shows the Access scheduled pill only when a cut-off is scheduled", () => {
  banner("2099-12-10");
  expect(screen.queryByText("Access scheduled")).toBeNull();
  cleanup();
  banner("2099-12-10", { accessCutoff: "Scheduled" });
  expect(screen.getByText("Access scheduled")).toBeTruthy();
});

it("requires a remark to cancel, then sends it", async () => {
  banner("2099-12-10");
  await user.click(screen.getByRole("button", { name: "Cancel resignation" }));
  await user.click(screen.getAllByRole("button", { name: "Cancel resignation" }).at(-1)!);
  expect(screen.getByRole("alert")).toBeTruthy();
  expect(submitCancellation).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText(/Remark/), { target: { value: "Stays on after talking with the manager" } });
  await user.click(screen.getAllByRole("button", { name: "Cancel resignation" }).at(-1)!);
  expect(submitCancellation).toHaveBeenCalledWith(7, expect.objectContaining({ remark: "Stays on after talking with the manager" }));
});

it("keeps cancelled resignations in the history and never mentions the reason", () => {
  const items = resignationHistory([resignation({ status: "Cancelled", cancelRemark: "Stays", cancelledAt: "2099-12-05 10:00:00+08", cancelledByName: "Hana HR", reason: "Health" })]);
  expect(items.map((item) => item.title)).toEqual(["Resignation (cancelled later)", "Resignation cancelled"]);
  expect(JSON.stringify(items)).not.toContain("Health");
  expect(activeResignation([resignation({ status: "Cancelled" })])).toBeUndefined();
  expect(resigningChip("2099-12-31")).toBe("Resigning · last day 31 Dec");
  expect(describeResignationActivity({ event: "cancelled" })).toBe("Resignation cancelled");
});
