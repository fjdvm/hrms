// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CoeHistory } from "@/components/employees/coe-history";
import { IssueCoe } from "@/components/employees/issue-coe";
import type { CoeDialog } from "@/lib/employee-coe";

const issueCertificate = vi.fn();
const resendCertificate = vi.fn();
vi.mock("@/app/(hrms)/employee-information/[id]/coe-actions", () => ({
  issueCertificate: (...args: unknown[]) => issueCertificate(...args), resendCertificate: (...args: unknown[]) => resendCertificate(...args),
}));
beforeEach(() => { issueCertificate.mockResolvedValue({}); resendCertificate.mockResolvedValue({}); });
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const user = userEvent.setup();
const facts: CoeDialog = { name: "Ellaine Mae Torres", position: "Branch Cashier", status: "Resigned", startDate: "2026-11-10", endDate: "2026-12-31", hasLetter: true, email: "ellaine@example.test", monthlyPay: 15500 };
const open = async (over: Partial<CoeDialog> = {}) => {
  render(<IssueCoe employeeId={7} facts={{ ...facts, ...over }} />);
  await user.click(screen.getByRole("button", { name: "Issue certificate" }));
};

it("shows the period, position, letter, the read-only personal email and the 7-day delivery note, with no pronoun", async () => {
  await open();
  expect(screen.getByText("10 Nov 2026 – 31 Dec 2026")).toBeTruthy();
  expect(screen.getByText("On record")).toBeTruthy();
  expect((screen.getByLabelText("Send to") as HTMLInputElement).readOnly).toBe(true);
  expect((screen.getByLabelText("Send to") as HTMLInputElement).value).toBe("ellaine@example.test");
  expect(screen.getByText("How Ellaine receives it")).toBeTruthy();
  expect(screen.getByText(/expires after 7 days/)).toBeTruthy();
  expect(document.body.textContent).not.toMatch(/\b(she|her|he|his)\b/i);
  expect(screen.getByText("Adds the monthly pay of ₱15,500.")).toBeTruthy();
});

it("issues without compensation by default and with compensation when chosen", async () => {
  await open();
  await user.click(screen.getByRole("button", { name: "Issue and email" }));
  await waitFor(() => expect(issueCertificate).toHaveBeenCalledWith(7, "without"));
  cleanup();
  await open();
  await user.click(screen.getByLabelText(/With compensation/));
  await user.click(screen.getByRole("button", { name: "Issue and email" }));
  await waitFor(() => expect(issueCertificate).toHaveBeenLastCalledWith(7, "with"));
});

it("disables compensation without the pay permission, and blocks a Resigned employee with no letter, with a clear message", async () => {
  await open({ monthlyPay: undefined });
  expect((screen.getByLabelText(/With compensation/) as HTMLInputElement).disabled).toBe(true);
  expect(screen.getByText("Needs permission to view pay.")).toBeTruthy();
  cleanup();
  await open({ hasLetter: false });
  expect(screen.getByText("Not on record")).toBeTruthy();
  expect(screen.getByText(/needs a resignation letter on record before a certificate can be issued/)).toBeTruthy();
  expect((screen.getByRole("button", { name: "Issue and email" }) as HTMLButtonElement).disabled).toBe(true);
});

it("shows a refusal from the server in the dialog and keeps it open", async () => {
  issueCertificate.mockResolvedValueOnce({ error: "HRMS could not reach file storage." });
  await open();
  await user.click(screen.getByRole("button", { name: "Issue and email" }));
  await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("HRMS could not reach file storage."));
});

const coe = { id: 3, withCompensation: false, issuedAt: "2026-12-01T02:00:00Z", issuedByName: "Bea Manager", snapshot: { name: "Ellaine", position: "Branch Cashier", startDate: "2026-11-10", endDate: null, issuedOn: "2026-12-01" }, links: 2, lastSentAt: "2026-12-05T02:00:00Z", lastExpiresAt: "2026-12-12T02:00:00Z" };

it("lists certificates with their links and expiry, and Resend asks for a new link for that certificate", async () => {
  render(<CoeHistory employeeId={7} coes={[coe]} canResend now="2026-12-07T00:00:00Z" />);
  expect(screen.getByText(/Issued 1 Dec 2026 · Without compensation/)).toBeTruthy();
  expect(screen.getByText(/2 links sent · latest link expires 12 Dec 2026/)).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Resend" }));
  await waitFor(() => expect(resendCertificate).toHaveBeenCalledWith(7, 3));
  expect(screen.getByRole("status").textContent).toBe("A new link was emailed.");
});

it("says a link expired, hides Resend without permission and renders nothing when there are none", () => {
  const { container } = render(<CoeHistory employeeId={7} coes={[coe]} canResend={false} now="2026-12-20T00:00:00Z" />);
  expect(screen.getByText(/latest link expired/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Resend" })).toBeNull();
  cleanup();
  expect(render(<CoeHistory employeeId={7} coes={[]} canResend now="2026-12-07T00:00:00Z" />).container.innerHTML).toBe("");
  expect(container).toBeTruthy();
});
