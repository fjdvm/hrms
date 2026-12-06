// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { OfferOverdueBanner } from "@/components/hiring/offer-overdue-banner";
import type { OfferChecklist, OfferDetail } from "@/lib/offers";

const extendDocumentDeadline = vi.fn();
const forfeitOffer = vi.fn();
vi.mock("@/app/(hrms)/offers/actions", () => ({
  extendDocumentDeadline: (...args: unknown[]) => extendDocumentDeadline(...args),
  forfeitOffer: (...args: unknown[]) => forfeitOffer(...args),
}));

beforeEach(() => {
  extendDocumentDeadline.mockResolvedValue({});
  forfeitOffer.mockResolvedValue({});
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => { cleanup(); extendDocumentDeadline.mockReset(); forfeitOffer.mockReset(); vi.unstubAllGlobals(); });

const offer = { id: 5, applicantName: "Ellaine Torres", role: "Branch Cashier", startDate: "2026-11-10" } as OfferDetail;
const checklist = (deadline: Partial<OfferChecklist["deadline"]> = {}) => ({
  submitted: 2, total: 7,
  deadline: { dueDate: "2026-11-05", daysOverdue: 3, overdue: true, extension: null, ...deadline },
}) as OfferChecklist;
const submitIn = (dialog: HTMLElement, name: string) => [...dialog.querySelectorAll("button")].find((button) => button.textContent === name)!;
const banner = (list = checklist(), today = "2026-11-08") => render(<OfferOverdueBanner offer={offer} checklist={list} today={today} />);

it("shows days overdue and the submitted count, and only on an Offer with overdue documents", () => {
  banner();
  expect(screen.getByText("Documents are 3 days overdue")).toBeTruthy();
  expect(screen.getByText(/due 5 Nov \(2 of 7 submitted\)/)).toBeTruthy();
  cleanup();
  const { container } = banner(checklist({ overdue: false, daysOverdue: 0 }));
  expect(container.innerHTML).toBe("");
});

it("sends the new deadline, the remark and the email choice, and needs a remark", async () => {
  banner();
  await userEvent.click(screen.getByRole("button", { name: "Extend deadline" }));
  expect(screen.getByText("Latest allowed date is 12 Nov 2026 (7 days after 5 Nov).")).toBeTruthy();
  await userEvent.click(submitIn(screen.getByRole("dialog"), "Extend deadline"));
  expect(screen.getByRole("alert").textContent).toBe("Write the reason for the extension.");
  expect(extendDocumentDeadline).not.toHaveBeenCalled();
  await userEvent.type(screen.getByLabelText(/Remark/), "NBI delayed");
  await userEvent.click(screen.getByRole("switch"));
  await userEvent.click(submitIn(screen.getByRole("dialog"), "Extend deadline"));
  expect(extendDocumentDeadline).toHaveBeenCalledWith(5, "2026-11-12", "NBI delayed", false);
});

it("hides Extend once the extension is used and says so", () => {
  banner(checklist({ extension: { previousDueDate: "2026-11-01", newDueDate: "2026-11-05", remark: "x", actorName: "Ada", extendedAt: new Date(), emailed: false } }));
  expect(screen.queryByRole("button", { name: "Extend deadline" })).toBeNull();
  expect(screen.getByText(/already used/)).toBeTruthy();
});

it("shows the forfeit facts and the fixed reason, then forfeits only on confirm", async () => {
  banner();
  await userEvent.click(screen.getByRole("button", { name: "Forfeit offer" }));
  const dialog = screen.getByRole("dialog");
  expect(dialog.textContent).toContain("2 of 7");
  expect(dialog.textContent).toContain("5 Nov 2026 · 3 days overdue");
  expect(dialog.textContent).toContain("Extension used");
  expect(dialog.textContent).toContain("Offer forfeited: documents not submitted");
  expect(forfeitOffer).not.toHaveBeenCalled();
  await userEvent.type(screen.getByLabelText(/Remark/), "No reply");
  await userEvent.click(submitIn(dialog, "Forfeit offer"));
  expect(forfeitOffer).toHaveBeenCalledWith(5, "No reply");
});
