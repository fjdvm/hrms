// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HoldDialog } from "@/components/retention/hold-dialog";

const actions = vi.hoisted(() => ({ placeRetentionHold: vi.fn(), liftRetentionHold: vi.fn(), eraseRecordNow: vi.fn() }));
vi.mock("@/app/(hrms)/retention-actions", () => actions);

const NOTE = "Erased now: personal details. Kept for the legal period until 31 Oct 2031.";
const RESULT = { kind: "employee", filesDeleted: 9, keptUntil: "2031-10-31", careersAccount: "none", erasedByName: "Ada Okafor", erasedOn: "2026-12-07" };
beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  actions.eraseRecordNow.mockResolvedValue({ result: RESULT });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

const open = async (kind: "employee" | "applicant" = "employee", offer = { ok: true as const, note: NOTE }) => {
  render(<HoldDialog kind={kind} subjectId="4" subtitle="Maria Santos · Cashier · Resigned" today="2026-12-07" erase={offer} />);
  await userEvent.click(screen.getByRole("button", { name: "Data request" }));
  await userEvent.click(screen.getByLabelText(/Erase personal data now/));
};

it("offers Erase when the server allows it, with who asked, the date, what stays, and the button off until the identity is confirmed", async () => {
  await open();
  expect((screen.getByLabelText(/Request received from/) as HTMLSelectElement).value).toBe("subject");
  expect(screen.getByRole("option", { name: "The former employee" })).toBeTruthy();
  expect((screen.getByLabelText(/Date received/) as HTMLInputElement).value).toBe("2026-12-07");
  expect(screen.getByText(NOTE)).toBeTruthy();
  expect(screen.getByText("This cannot be undone")).toBeTruthy();
  const erase = screen.getByRole("button", { name: "Erase now" }) as HTMLButtonElement;
  expect(erase.disabled).toBe(true);
  await userEvent.click(screen.getByLabelText("I verified who is asking"));
  expect(erase.disabled).toBe(false);
});

it("names the applicant as the requester for an Applicant", async () => {
  await open("applicant");
  expect(screen.getByRole("option", { name: "The applicant" })).toBeTruthy();
});

it("sends the answers, then shows the counts, what is kept and who recorded it, and Done closes", async () => {
  await open();
  await userEvent.selectOptions(screen.getByLabelText(/Request received from/), "representative");
  fireEvent.change(screen.getByLabelText(/Date received/), { target: { value: "2026-12-05" } });
  await userEvent.click(screen.getByLabelText("I verified who is asking"));
  await userEvent.type(screen.getByLabelText(/^Remark/), "Checked the employee ID card");
  await userEvent.click(screen.getByRole("button", { name: "Erase now" }));

  await waitFor(() => expect(actions.eraseRecordNow).toHaveBeenCalledWith("employee", "4", { requestedBy: "representative", receivedOn: "2026-12-05", confirmed: true, remark: "Checked the employee ID card" }));
  expect(await screen.findByText("Data request completed")).toBeTruthy();
  expect(screen.getByText(/Personal details, 9 files/)).toBeTruthy();
  expect(screen.getByText("Payroll and statutory records until 31 Oct 2031")).toBeTruthy();
  expect(screen.getByText("Name, dates and rehire eligibility only")).toBeTruthy();
  expect(screen.getByText("Data request recorded by Ada Okafor on 7 Dec 2026, with counts and no personal data")).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "Done" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("shows a pending Careers account in the result", async () => {
  actions.eraseRecordNow.mockResolvedValue({ result: { ...RESULT, kind: "applicant", keptUntil: null, careersAccount: "pending" } });
  await open("applicant");
  await userEvent.click(screen.getByLabelText("I verified who is asking"));
  await userEvent.click(screen.getByRole("button", { name: "Erase now" }));
  expect(await screen.findByText(/Pending: Careers could not be reached/)).toBeTruthy();
  expect(screen.queryByText("Name, dates and rehire eligibility only")).toBeNull();
});

it("shows the server's refusal, such as a hold, and stays open", async () => {
  actions.eraseRecordNow.mockResolvedValue({ error: "This record has a retention hold. Lift the hold first, then erase." });
  await open();
  await userEvent.click(screen.getByLabelText("I verified who is asking"));
  await userEvent.click(screen.getByRole("button", { name: "Erase now" }));
  expect((await screen.findByRole("alert")).textContent).toContain("Lift the hold first");
  expect(screen.getByRole("dialog")).toBeTruthy();
});

it("rejects a remark with an ID or phone number before sending anything", async () => {
  await open();
  await userEvent.click(screen.getByLabelText("I verified who is asking"));
  await userEvent.type(screen.getByLabelText(/^Remark/), "ID 12345678901");
  await userEvent.click(screen.getByRole("button", { name: "Erase now" }));
  expect((await screen.findByRole("alert")).textContent).toContain("Leave personal details out");
  expect(actions.eraseRecordNow).not.toHaveBeenCalled();
});

it("keeps Erase off, with the reason, when the server says no", async () => {
  render(<HoldDialog kind="employee" subjectId="4" subtitle="x" today="2026-12-07" erase={{ ok: false, hint: "Only Super Admin, HRMS Manager and Admin can erase." }} />);
  await userEvent.click(screen.getByRole("button", { name: "Data request" }));
  expect((screen.getByLabelText(/Erase personal data now/) as HTMLInputElement).disabled).toBe(true);
  expect(screen.getByText("(Only Super Admin, HRMS Manager and Admin can erase.)")).toBeTruthy();
});
