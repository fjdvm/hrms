// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ChangeStartDate } from "@/components/employees/change-start-date";
import { StartDateHistory } from "@/components/employees/start-date-history";
import type { StartDateHistoryEntry } from "@/lib/start-date-change";

const requestStartDateProof = vi.fn();
const submitStartDateChange = vi.fn();
const loadStartDateHistory = vi.fn();
const putWithProgress = vi.fn();
vi.mock("@/app/(hrms)/employee-information/[id]/start-date-actions", () => ({
  requestStartDateProof: (...args: unknown[]) => requestStartDateProof(...args),
  submitStartDateChange: (...args: unknown[]) => submitStartDateChange(...args),
  loadStartDateHistory: (...args: unknown[]) => loadStartDateHistory(...args),
}));
vi.mock("@/lib/loading-bar/upload", () => ({ putWithProgress: (...args: unknown[]) => putWithProgress(...args) }));

beforeEach(() => {
  requestStartDateProof.mockResolvedValue({ fileId: "proof-1", uploadUrl: "https://upload.test/put" });
  submitStartDateChange.mockResolvedValue({});
  putWithProgress.mockResolvedValue({ ok: true, status: 200 });
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

const user = userEvent.setup({ applyAccept: false });
const proof = new File(["%PDF"], "Letter.pdf", { type: "application/pdf" });
async function open(changes = 2, probationEnd: string | null = "2099-07-10") {
  render(<ChangeStartDate employeeId={7} name="Ellaine Mae Torres" position="Branch Cashier" startDate="2099-01-10" probationEnd={probationEnd} changes={changes} />);
  await user.click(screen.getByRole("button", { name: "Change start date" }));
}
const pick = (value: string) => fireEvent.change(screen.getByLabelText(/New start date/), { target: { value } });
const submit = () => user.click(screen.getAllByRole("button", { name: "Change start date" }).at(-1)!);

it("shows the current dates, how far the new date moves, where the probation end lands and how many times it changed", async () => {
  await open();
  expect(screen.getByText("Ellaine Mae Torres · Branch Cashier · Onboarding")).toBeTruthy();
  expect(screen.getByText("10 Jan 2099")).toBeTruthy();
  expect(screen.getByText("10 Jul 2099")).toBeTruthy();
  pick("2099-01-17");
  expect(screen.getByText("Moves 7 days later. Only available while Onboarding.")).toBeTruthy();
  expect(screen.getByRole("note").textContent).toContain("Probation end moves to 17 Jul 2099 (the same 7 days)");
  expect(screen.getByRole("note").textContent).toContain("The account request keeps its date.");
  expect(screen.getByText("Changed 2 times so far")).toBeTruthy();
  expect(screen.getByText("Email Ellaine the new date")).toBeTruthy();
});

it("asks for a date and a remark before sending anything", async () => {
  await open();
  await submit();
  expect(screen.getByRole("alert").textContent).toBe("Choose the new start date.");
  pick("2099-01-17");
  await submit();
  expect(screen.getByRole("alert").textContent).toBe("Write the reason for the change.");
  expect(submitStartDateChange).not.toHaveBeenCalled();
});

it("sends the change with the email on by default, and closes", async () => {
  await open();
  pick("2099-01-17");
  await user.type(screen.getByLabelText(/Remark/), "Training batch moved.");
  await submit();
  expect(submitStartDateChange).toHaveBeenCalledWith(7, { newStartDate: "2099-01-17", remark: "Training batch moved.", proofFileId: undefined, emailApplicant: true });
  expect(requestStartDateProof).not.toHaveBeenCalled();
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("uploads the proof first: address, bytes, then the change with the file", async () => {
  await open();
  pick("2099-01-17");
  await user.type(screen.getByLabelText(/Remark/), "Moved.");
  await user.upload(screen.getByLabelText(/Attach a file/), proof);
  await user.click(screen.getByRole("switch"));
  await submit();
  expect(requestStartDateProof).toHaveBeenCalledWith(7, { filename: "Letter.pdf", contentType: "application/pdf", size: 4 });
  expect(putWithProgress).toHaveBeenCalledWith("https://upload.test/put", proof, { contentType: "application/pdf" });
  expect(submitStartDateChange).toHaveBeenCalledWith(7, { newStartDate: "2099-01-17", remark: "Moved.", proofFileId: "proof-1", emailApplicant: false });
  expect(requestStartDateProof.mock.invocationCallOrder[0]).toBeLessThan(putWithProgress.mock.invocationCallOrder[0]);
  expect(putWithProgress.mock.invocationCallOrder[0]).toBeLessThan(submitStartDateChange.mock.invocationCallOrder[0]);
});

it("refuses a file type that is not allowed, and keeps the dialog open with the server's message when the change is refused", async () => {
  await open();
  await user.upload(screen.getByLabelText(/Attach a file/), new File(["x"], "notes.zip", { type: "application/zip" }));
  expect(screen.getByRole("alert").textContent).toMatch(/PDF or an image/);
  await user.click(screen.getByRole("button", { name: "Remove file" }));
  pick("2099-01-17");
  await user.type(screen.getByLabelText(/Remark/), "Moved.");
  submitStartDateChange.mockResolvedValue({ error: "The start date changed since this dialog opened." });
  await submit();
  await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("The start date changed since this dialog opened."));
  expect(screen.getByRole("dialog")).toBeTruthy();
});

const entries: StartDateHistoryEntry[] = [
  { id: "2", startDate: "2099-01-17", previousStartDate: "2099-01-10", probationEnd: "2099-07-17", remark: "Training batch moved.", proofFileName: "Letter.pdf", proofUrl: "/api/employees/7/start-date/2/proof",
    actorName: "Ada Okafor", occurredAt: "2099-01-05 06:14:00+00", current: true, original: false },
  { id: "original", startDate: "2099-01-10", previousStartDate: null, probationEnd: null, remark: "", proofFileName: null, proofUrl: null,
    actorName: "System", occurredAt: "2098-12-29 03:00:00+00", current: false, original: true },
];

it("lists each change with its dates, remark, proof, who and when, and the original date last", async () => {
  loadStartDateHistory.mockResolvedValue({ entries });
  render(<StartDateHistory employeeId={7} name="Ellaine Mae Torres" position="Branch Cashier" changes={1} />);
  await user.click(screen.getByRole("button", { name: "Start date history" }));
  expect(await screen.findByText("Training batch moved.")).toBeTruthy();
  expect(loadStartDateHistory).toHaveBeenCalledWith(7);
  expect(screen.getByText("Current")).toBeTruthy();
  expect(screen.getByText("from 10 Jan · probation ends 17 Jul 2099")).toBeTruthy();
  expect(screen.getByText("Ada Okafor · 5 Jan 2099, 2:14 PM")).toBeTruthy();
  expect(screen.getByRole("link", { name: /Letter\.pdf/ }).getAttribute("href")).toBe("/api/employees/7/start-date/2/proof");
  expect(screen.getByText("Original start date, from the accepted offer")).toBeTruthy();
  expect(screen.getByText("Offer accepted 29 Dec 2098.")).toBeTruthy();
  expect(screen.getByText("1 change")).toBeTruthy();
});

it("says so when the history cannot be loaded", async () => {
  loadStartDateHistory.mockResolvedValue({ error: "HRMS could not reach the Portal." });
  render(<StartDateHistory employeeId={7} name="Ellaine Mae Torres" position="Branch Cashier" changes={1} />);
  await user.click(screen.getByRole("button", { name: "Start date history" }));
  expect((await screen.findByRole("alert")).textContent).toBe("HRMS could not reach the Portal.");
});
