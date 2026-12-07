// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mocks = vi.hoisted(() => ({ mark: vi.fn(), refresh: vi.fn() }));
vi.mock("@/app/(hrms)/employee-onboarding/actions", () => ({ loadAccountRequestOptions: vi.fn(), sendAccountRequests: vi.fn(), markNoAccountNeededMany: mocks.mark }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));

import { HeaderCheckbox, OnboardingSelection, RowCheckbox, SelectionBar } from "@/components/employees/onboarding-selection";

const hire = (id: number, name: string, position: string) => ({ id, name, initials: "H", employeeNumber: `BR-${id}`, position, startDate: "2099-01-01", workEmail: "x@y.ph", actions: ["request"] });
const rows = [hire(1, "Ellaine Torres", "Branch Cashier"), hire(2, "Marco Reyes", "Branch Cashier"), hire(3, "Jomar Villanueva", "Cook")] as never[];
const user = userEvent.setup();
beforeEach(() => { vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }); });
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

const screenOf = () => (
  <OnboardingSelection rows={rows}>
    <SelectionBar /><HeaderCheckbox />
    {(rows as { id: number; name: string }[]).map((r) => <RowCheckbox key={r.id} id={r.id} name={r.name} />)}
  </OnboardingSelection>
);
const pickAll = () => user.click(screen.getByRole("checkbox", { name: /Select all new hires/ }));
const checked = (name: string) => screen.getByRole("checkbox", { name: `Select ${name}`, hidden: true }).getAttribute("aria-checked");

it("asks once for the whole selection and sends nothing until confirmed; Cancel leaves the selection as it was", async () => {
  render(screenOf());
  await pickAll();
  await user.click(screen.getByRole("button", { name: "No account needed" }));
  expect(screen.getByText("Mark 3 new hires as needing no account?")).toBeTruthy();
  expect(mocks.mark).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Cancel" }));
  expect(mocks.mark).not.toHaveBeenCalled();
  expect(screen.getByRole("region", { name: "Selected new hires" }).textContent).toContain("3 selected");
});

it("one confirmation marks them all and lists each; marked hires leave the selection and refused ones stay with their reason", async () => {
  mocks.mark.mockResolvedValueOnce({ ok: true, result: { marked: 2, notMarked: 1, outcomes: [
    { employeeId: 1, name: "Ellaine Torres", status: "marked" }, { employeeId: 2, name: "Marco Reyes", status: "marked" },
    { employeeId: 3, name: "Jomar Villanueva", status: "not-marked", reason: "conflict", message: "This person already has an active request, is already marked, or has started." },
  ] } });
  render(screenOf());
  await pickAll();
  await user.click(screen.getByRole("button", { name: "No account needed" }));
  await user.click(screen.getByRole("button", { name: "Mark as no account needed" }));
  expect(mocks.mark).toHaveBeenCalledWith([1, 2, 3]);
  expect(await screen.findByText("2 marked, 1 needs attention")).toBeTruthy();
  expect(screen.getAllByText("Marked")).toHaveLength(2);
  expect(screen.getByText("Not marked")).toBeTruthy();
  expect(screen.getByText(/already has an active request/)).toBeTruthy();
  expect(mocks.refresh).toHaveBeenCalled();
  expect(checked("Ellaine Torres")).toBe("false");
  expect(checked("Jomar Villanueva")).toBe("true");
  await user.click(screen.getByRole("button", { name: "Close" }));
  expect(screen.queryByText("2 marked, 1 needs attention")).toBeNull();
  expect(screen.getByRole("region", { name: "Selected new hires" }).textContent).toContain("1 selected");
});

it("shows the server's message and keeps the question open when the whole action is refused", async () => {
  mocks.mark.mockResolvedValueOnce({ ok: false, error: "Select up to 25 at a time." });
  render(screenOf());
  await pickAll();
  await user.click(screen.getByRole("button", { name: "No account needed" }));
  await user.click(screen.getByRole("button", { name: "Mark as no account needed" }));
  expect((await screen.findByRole("alert")).textContent).toBe("Select up to 25 at a time.");
  expect(screen.getByText("Mark 3 new hires as needing no account?")).toBeTruthy();
});

it("keeps the result open after everything is marked and the selection is empty", async () => {
  mocks.mark.mockResolvedValueOnce({ ok: true, result: { marked: 1, notMarked: 0, outcomes: [{ employeeId: 3, name: "Jomar Villanueva", status: "marked" }] } });
  render(screenOf());
  await user.click(screen.getByRole("checkbox", { name: "Select Jomar Villanueva" }));
  await user.click(screen.getByRole("button", { name: "No account needed" }));
  await user.click(screen.getByRole("button", { name: "Mark as no account needed" }));
  expect(await screen.findByText("1 marked as no account needed")).toBeTruthy();
  expect(screen.queryByRole("region", { name: "Selected new hires" })).toBeNull();
});
