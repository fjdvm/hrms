// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HoldBadge, HoldBanner } from "@/components/retention/hold-banner";
import { HoldDialog } from "@/components/retention/hold-dialog";

const actions = vi.hoisted(() => ({ placeRetentionHold: vi.fn(), liftRetentionHold: vi.fn() }));
vi.mock("@/app/(hrms)/retention-actions", () => actions);

const hold = { id: 1, placedByName: "Ada Okafor", placedOn: "2026-12-07", endsOn: null, reason: "Labour case pending", remark: null };
beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  actions.placeRetentionHold.mockResolvedValue({});
  actions.liftRetentionHold.mockResolvedValue({});
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

const open = async () => {
  render(<HoldDialog kind="employee" subjectId="1" subtitle="Maria Santos · Cashier · Regular" today="2026-12-07" erase={{ ok: false, hint: "Only after the record has ended." }} />);
  await userEvent.click(screen.getByRole("button", { name: "Data request" }));
};

it("opens with the hold choice selected and Erase shown but not available, with the reason", async () => {
  await open();
  expect(screen.getByText("Maria Santos · Cashier · Regular")).toBeTruthy();
  expect((screen.getByLabelText(/Erase personal data now/) as HTMLInputElement).disabled).toBe(true);
  expect(screen.getByText("(Only after the record has ended.)")).toBeTruthy();
  expect((screen.getByLabelText(/Hold from deletion/) as HTMLInputElement).checked).toBe(true);
  expect(screen.getByText("Visible to HR only. Never shown to the employee or in any certificate.")).toBeTruthy();
  expect(screen.getByText("You can lift the hold at any time")).toBeTruthy();
});

it("will not place a hold without a reason or with a long digit run, and shows why", async () => {
  await open();
  await userEvent.click(screen.getByRole("button", { name: "Place hold" }));
  expect((await screen.findByRole("alert")).textContent).toBe("Enter a reason.");
  await userEvent.selectOptions(screen.getByLabelText(/^Reason/), "Other");
  await userEvent.type(screen.getByLabelText("Other reason"), "Call 09171234567");
  await userEvent.click(screen.getByRole("button", { name: "Place hold" }));
  expect((await screen.findByRole("alert")).textContent).toContain("Leave personal details out");
  expect(actions.placeRetentionHold).not.toHaveBeenCalled();
});

it("places the hold with the reason, end date and remark, then closes", async () => {
  await open();
  await userEvent.selectOptions(screen.getByLabelText(/^Reason/), "Other");
  await userEvent.type(screen.getByLabelText("Other reason"), "Labour case pending");
  fireEvent.change(screen.getByLabelText(/^Hold until/), { target: { value: "2026-12-31" } });
  await userEvent.type(screen.getByLabelText(/^Remark/), "Ask legal first");
  await userEvent.click(screen.getByRole("button", { name: "Place hold" }));
  await waitFor(() => expect(actions.placeRetentionHold).toHaveBeenCalledWith("employee", "1", { reason: "Labour case pending", endsOn: "2026-12-31", remark: "Ask legal first" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("shows the server's refusal and stays open", async () => {
  actions.placeRetentionHold.mockResolvedValue({ error: "This record already has a retention hold. Reload the page to see it." });
  await open();
  await userEvent.selectOptions(screen.getByLabelText(/^Reason/), "Other");
  await userEvent.type(screen.getByLabelText("Other reason"), "Dispute");
  await userEvent.click(screen.getByRole("button", { name: "Place hold" }));
  expect((await screen.findByRole("alert")).textContent).toContain("already has a retention hold");
  expect(screen.getByRole("dialog")).toBeTruthy();
});

it("the Employee banner names who placed it and the reason, and Lift hold lifts it", async () => {
  render(<><HoldBadge /><HoldBanner kind="employee" subjectId="1" hold={hold} /></>);
  expect(screen.getByText("Retention hold")).toBeTruthy();
  const banner = screen.getByRole("region", { name: "Retention hold" });
  expect(banner.textContent).toContain("Retention hold placed by Ada Okafor on 7 Dec 2026");
  expect(banner.textContent).toContain("Held from deletion");
  expect(banner.textContent).toContain("Reason: Labour case pending (visible to HR only).");
  await userEvent.click(screen.getByRole("button", { name: "Lift hold" }));
  await waitFor(() => expect(actions.liftRetentionHold).toHaveBeenCalledWith("employee", "1"));
});

it("the Applicant banner says the application is skipped and shows an end date when there is one", () => {
  render(<HoldBanner kind="applicant" subjectId="4" hold={{ ...hold, endsOn: "2026-12-31" }} />);
  const text = screen.getByRole("region", { name: "Retention hold" }).textContent;
  expect(text).toContain("Placed by Ada Okafor on 7 Dec 2026.");
  expect(text).toContain("Retention jobs skip this application until a person lifts the hold.");
  expect(text).toContain("It lifts itself after 31 Dec 2026.");
});

it("shows a Lift hold error", async () => {
  actions.liftRetentionHold.mockResolvedValue({ error: "This record has no active hold. Reload the page to see its current state." });
  render(<HoldBanner kind="employee" subjectId="1" hold={hold} />);
  await userEvent.click(screen.getByRole("button", { name: "Lift hold" }));
  expect((await screen.findByRole("alert")).textContent).toContain("no active hold");
});

it("offers usual reasons in a dropdown and takes one without typing", async () => {
  await open();
  await userEvent.selectOptions(screen.getByLabelText(/^Reason/), "Ongoing audit or investigation");
  await userEvent.click(screen.getByRole("button", { name: "Place hold" }));
  await waitFor(() => expect(actions.placeRetentionHold).toHaveBeenCalledWith("employee", "1", expect.objectContaining({ reason: "Ongoing audit or investigation" })));
});
