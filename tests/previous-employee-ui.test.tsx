// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PreviousEmployeeBadge } from "@/components/hiring/previous-employee-badge";
import { PreviousEmployeeBanner } from "@/components/hiring/previous-employee-banner";
import { LinkFormerEmployee } from "@/components/hiring/link-former-employee";
import type { FlagDetails, FlagSummary } from "@/lib/previous-employee-terms";

const confirmPreviousEmployee = vi.fn();
const dismissPreviousEmployee = vi.fn();
const readPreviousEmployment = vi.fn();
const searchFormerEmployees = vi.fn();
const linkFormerEmployee = vi.fn();
vi.mock("@/app/(hrms)/applicants/[id]/previous-employee-actions", () => ({
  confirmPreviousEmployee: (...a: unknown[]) => confirmPreviousEmployee(...a),
  dismissPreviousEmployee: (...a: unknown[]) => dismissPreviousEmployee(...a),
  readPreviousEmployment: (...a: unknown[]) => readPreviousEmployment(...a),
  searchFormerEmployees: (...a: unknown[]) => searchFormerEmployees(...a),
  linkFormerEmployee: (...a: unknown[]) => linkFormerEmployee(...a),
}));
beforeEach(() => {
  for (const mock of [confirmPreviousEmployee, dismissPreviousEmployee, linkFormerEmployee]) mock.mockResolvedValue({});
  searchFormerEmployees.mockResolvedValue({ found: [] });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const user = userEvent.setup();
const flag: FlagSummary = { id: 5, state: "open", source: "name", sameMobile: true, name: "Maria Santos", employeeNumber: "BR-EMP-0001", position: "Cashier", branch: "Cainta", startDate: "2025-01-06", endDate: "2026-03-31", canSeeDetails: true };
const details: FlagDetails = { employeeId: 3, position: "Cashier", branch: "Cainta", startDate: "2025-01-06", endDate: "2026-03-31", status: "Resigned", rehireEligible: false, rehireRemark: "Left without notice" };
const banner = (over: Partial<FlagSummary> = {}) => render(<PreviousEmployeeBanner applicationId={9} applicantName="Maria Santos" jobTitle="Cashier" flag={{ ...flag, ...over }} />);

it("badges an open flag with a question mark and a confirmed one without", () => {
  render(<><PreviousEmployeeBadge state="open" /><PreviousEmployeeBadge state="confirmed" /></>);
  expect(screen.getByText("Previous employee?")).toBeTruthy();
  expect(screen.getByText("Previous employee")).toBeTruthy();
});

it("shows the open banner with the match and dates, never how the employment ended", () => {
  banner();
  expect(screen.getByText("Possible previous employee")).toBeTruthy();
  expect(screen.getByText("Needs review")).toBeTruthy();
  expect(screen.getByText(/Maria Santos · Cashier/)).toBeTruthy();
  expect(screen.getByText(/The mobile number is also the same/)).toBeTruthy();
  expect(document.body.textContent).not.toMatch(/Resigned|Terminated|AWOL|eligible/i);
});

it("reviews the match and confirms or dismisses it from the dialog", async () => {
  banner();
  await user.click(screen.getByRole("button", { name: "Review match" }));
  expect(screen.getByText("Dismissing is permanent for this application")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "This is the same person" }));
  await waitFor(() => expect(confirmPreviousEmployee).toHaveBeenCalledWith(9, 5));
  cleanup();
  banner();
  await user.click(screen.getByRole("button", { name: "Review match" }));
  await user.click(screen.getByRole("button", { name: "Not the same person" }));
  await waitFor(() => expect(dismissPreviousEmployee).toHaveBeenCalledWith(9, 5));
});

it("dismisses straight from the banner and shows a refusal", async () => {
  dismissPreviousEmployee.mockResolvedValueOnce({ error: "That flag was already decided." });
  banner();
  await user.click(screen.getByRole("button", { name: "Not the same person" }));
  expect((await screen.findByRole("alert")).textContent).toBe("That flag was already decided.");
});

it("warns only when the confirmed person is not eligible for rehire, and never shows the reason", async () => {
  readPreviousEmployment.mockResolvedValueOnce({ details });
  banner({ state: "confirmed" });
  await user.click(screen.getByRole("button", { name: "View details" }));
  expect(await screen.findByText("Not eligible for rehire")).toBeTruthy();
  expect(screen.getByText("Left without notice")).toBeTruthy();
  expect(screen.getByText(/reason for leaving is never shown/)).toBeTruthy();
  cleanup();
  readPreviousEmployment.mockResolvedValueOnce({ details: { ...details, rehireEligible: true, rehireRemark: null } });
  banner({ state: "confirmed" });
  await user.click(screen.getByRole("button", { name: "View details" }));
  expect(await screen.findByText("Eligible")).toBeTruthy();
  expect(screen.queryByText("Not eligible for rehire")).toBeNull();
  cleanup();
  readPreviousEmployment.mockResolvedValueOnce({ details: { ...details, rehireEligible: null, rehireRemark: null } });
  banner({ state: "confirmed" });
  await user.click(screen.getByRole("button", { name: "View details" }));
  expect(await screen.findByText("Not recorded")).toBeTruthy();
  expect(screen.queryByText("Not eligible for rehire")).toBeNull();
});

it("explains the Employee Information requirement instead of loading details without it", async () => {
  banner({ state: "confirmed", canSeeDetails: false });
  await user.click(screen.getByRole("button", { name: "View details" }));
  expect(screen.getByText(/needs access to Employee Information/)).toBeTruthy();
  expect(readPreviousEmployment).not.toHaveBeenCalled();
});

it("searches past employees, links one, and says when nothing matches", async () => {
  render(<LinkFormerEmployee applicationId={9} applicantName="Maria Santos" />);
  await user.click(screen.getByRole("button", { name: "Link a former employee" }));
  await user.type(screen.getByLabelText("Name or Employee ID"), "zz");
  await user.click(screen.getByRole("button", { name: "Search" }));
  expect(await screen.findByText("No past employee matches.")).toBeTruthy();
  searchFormerEmployees.mockResolvedValueOnce({ found: [{ id: 3, employeeNumber: "BR-EMP-0003", name: "Maria Santos", position: "Cashier", branch: "Cainta" }] });
  await user.click(screen.getByRole("button", { name: "Search" }));
  await user.click(await screen.findByRole("button", { name: "Link" }));
  await waitFor(() => expect(linkFormerEmployee).toHaveBeenCalledWith(9, 3));
});
