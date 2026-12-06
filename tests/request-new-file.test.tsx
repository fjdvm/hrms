// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CancelNewFileRequest, RequestNewFile } from "@/components/hiring/request-new-file";

const requestNewFile = vi.fn();
const cancelNewFileRequest = vi.fn();
vi.mock("@/app/(hrms)/offers/actions", () => ({
  requestNewFile: (...args: unknown[]) => requestNewFile(...args),
  cancelNewFileRequest: (...args: unknown[]) => cancelNewFileRequest(...args),
}));

beforeEach(() => {
  requestNewFile.mockResolvedValue({});
  cancelNewFileRequest.mockResolvedValue({});
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => { cleanup(); requestNewFile.mockReset(); cancelNewFileRequest.mockReset(); vi.unstubAllGlobals(); });

async function open() {
  render(<RequestNewFile offerId={5} type="nbi" label="NBI clearance" fileName="NBI_clearance.pdf" fromApplication={false} applicantName="Ellaine Torres" today="2099-11-01" />);
  await userEvent.click(screen.getByRole("button", { name: "Request a new file of NBI clearance" }));
}

it("shows the current file and the staff-only note, with the due date five days out and the email on", async () => {
  await open();
  expect(screen.getByText("NBI_clearance.pdf")).toBeTruthy();
  expect(screen.getByText("Submitted")).toBeTruthy();
  expect(screen.getByRole("note").textContent).toContain("staff only");
  expect((screen.getByLabelText(/Submit by/) as HTMLInputElement).value).toBe("2099-11-06");
  expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("true");
});

it("won't send without a reason", async () => {
  await open();
  await userEvent.click(screen.getByRole("button", { name: "Send request" }));
  expect(screen.getByRole("alert").textContent).toBe("Choose why a new file is needed.");
  expect(requestNewFile).not.toHaveBeenCalled();
});

it("cancels an open request", async () => {
  render(<CancelNewFileRequest offerId={5} requestId={9} label="NBI clearance" />);
  await userEvent.click(screen.getByRole("button", { name: "Cancel the request for a new NBI clearance" }));
  expect(cancelNewFileRequest).toHaveBeenCalledWith(5, 9);
});

it("shows why a cancel was refused", async () => {
  cancelNewFileRequest.mockResolvedValue({ error: "This request is no longer open." });
  render(<CancelNewFileRequest offerId={5} requestId={9} label="NBI clearance" />);
  await userEvent.click(screen.getByRole("button", { name: /Cancel the request/ }));
  expect((await screen.findByRole("alert")).textContent).toBe("This request is no longer open.");
});
