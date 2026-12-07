// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mocks = vi.hoisted(() => ({ load: vi.fn(), send: vi.fn(), refresh: vi.fn() }));
vi.mock("@/app/(hrms)/employee-onboarding/actions", () => ({ loadAccountRequestOptions: mocks.load, sendAccountRequests: mocks.send }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));

import { HeaderCheckbox, OnboardingSelection, RowCheckbox, SelectionBar } from "@/components/employees/onboarding-selection";

const hire = (id: number, name: string, position: string, startDate: string) => ({ id, name, initials: name.slice(0, 2).toUpperCase(), employeeNumber: `BR-EMP-00${id}`, position, startDate, workEmail: `${name.split(" ")[0].toLowerCase()}@brenraphaels.ph`, actions: ["request"] });
const rows = [hire(1, "Ellaine Torres", "Branch Cashier", "2020-11-10"), hire(2, "Marco Reyes", "Branch Cashier", "2099-11-12"), hire(3, "Jomar Villanueva", "Production Staff", "2099-11-16")] as never[];
const options = {
  roles: [{ id: "r1", name: "Branch Cashier", moduleIds: ["m1", "m2"] }, { id: "r2", name: "Staff/Employee", moduleIds: ["m2"] }],
  systems: [{ id: "s1", name: "HRMS", modules: [{ id: "m1", name: "Orders" }, { id: "m2", name: "Inventory" }] }],
};
const user = userEvent.setup();

beforeEach(() => {
  mocks.load.mockResolvedValue({ ok: true, options });
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

const screenOf = () => (
  <OnboardingSelection rows={rows}>
    <SelectionBar />
    <HeaderCheckbox />
    {(rows as { id: number; name: string }[]).map((r) => <RowCheckbox key={r.id} id={r.id} name={r.name} />)}
  </OnboardingSelection>
);
async function openAll() {
  render(screenOf());
  await user.click(screen.getByRole("checkbox", { name: /Select all new hires/ }));
  await user.click(screen.getByRole("button", { name: /Request user accounts/ }));
  await screen.findByRole("heading", { name: "Branch Cashier" });
}
const group = (position: string) => screen.getByRole("region", { name: `${position} group` });

it("shows one group per position, the Role chosen from an exact match with its Modules, and none chosen for a position with no Role", async () => {
  await openAll();
  expect(screen.getByText("3 new hires · sent to the admin portal as one batch")).toBeTruthy();
  const cashiers = group("Branch Cashier");
  expect((within(cashiers).getByLabelText(/^Role/) as HTMLSelectElement).value).toBe("r1");
  expect(within(cashiers).getByText("Matched from position")).toBeTruthy();
  expect(within(cashiers).getByRole("checkbox", { name: "Orders" }).getAttribute("aria-checked")).toBe("true");
  expect(within(cashiers).getByRole("checkbox", { name: "Inventory" }).getAttribute("aria-checked")).toBe("true");
  expect(within(cashiers).getByText("2 hires")).toBeTruthy();
  const staff = group("Production Staff");
  expect((within(staff).getByLabelText(/^Role/) as HTMLSelectElement).value).toBe("");
  expect(within(staff).getByRole("alert").textContent).toMatch(/Nothing in this group is sent until you do/);
  expect(within(staff).queryByRole("checkbox", { name: "Orders" })).toBeNull();
  expect(screen.getByRole("button", { name: "Send 2 requests" })).toBeTruthy();
});

it("each hire has an editable suggested email and a date defaulting to their start date, with the already-started note", async () => {
  await openAll();
  expect((screen.getByLabelText("Work email for Ellaine Torres") as HTMLInputElement).value).toBe("ellaine@brenraphaels.ph");
  expect((screen.getByLabelText("Needs access from, Ellaine Torres") as HTMLInputElement).value).toBe("2020-11-10");
  expect(within(group("Branch Cashier")).getAllByText(/already started/)).toHaveLength(1);
  expect((screen.getByLabelText("Needs access from, Marco Reyes") as HTMLInputElement).value).toBe("2099-11-12");
});

it("choosing a Role for the group with none makes it sendable, with that Role's Modules and the 'Chosen by you' badge", async () => {
  await openAll();
  await user.selectOptions(within(group("Production Staff")).getByLabelText(/^Role/), "r2");
  expect(within(group("Production Staff")).getByText("Chosen by you")).toBeTruthy();
  expect(within(group("Production Staff")).getByRole("checkbox", { name: "Inventory" }).getAttribute("aria-checked")).toBe("true");
  expect(within(group("Production Staff")).getByRole("checkbox", { name: "Orders" }).getAttribute("aria-checked")).toBe("false");
  expect(screen.getByRole("button", { name: "Send 3 requests" })).toBeTruthy();
});

it("sends the Portal's ids per group with the note, then lists Sent and Not sent; sent hires leave the selection, Not sent stay, and retry opens only them", async () => {
  mocks.send.mockResolvedValueOnce({ ok: true, result: { sent: 2, notSent: 1, outcomes: [
    { employeeId: 1, name: "Ellaine Torres", status: "sent", reference: "RQ-0001" },
    { employeeId: 2, name: "Marco Reyes", status: "sent", reference: "RQ-0002" },
    { employeeId: 3, name: "Jomar Villanueva", status: "not-sent", reason: "email-taken", message: "That work email is already on another request. Change it and retry." },
  ] } });
  await openAll();
  await user.selectOptions(within(group("Production Staff")).getByLabelText(/^Role/), "r2");
  await user.type(screen.getByLabelText(/Note to admin/), "Please prioritise");
  await user.click(screen.getByRole("button", { name: "Send 3 requests" }));
  expect(mocks.send).toHaveBeenCalledWith({ note: "Please prioritise", groups: [
    { roleId: "r1", moduleIds: ["m1", "m2"], hires: [{ employeeId: 1, workEmail: "ellaine@brenraphaels.ph", neededFrom: "2020-11-10" }, { employeeId: 2, workEmail: "marco@brenraphaels.ph", neededFrom: "2099-11-12" }] },
    { roleId: "r2", moduleIds: ["m2"], hires: [{ employeeId: 3, workEmail: "jomar@brenraphaels.ph", neededFrom: "2099-11-16" }] },
  ] });
  expect(await screen.findByText("2 sent, 1 needs attention")).toBeTruthy();
  expect(screen.getAllByText("Sent")).toHaveLength(2);
  expect(screen.getByText("Not sent")).toBeTruthy();
  expect(screen.getByText(/already on another request/)).toBeTruthy();
  expect(screen.getByText("1 request left to send")).toBeTruthy();
  expect(mocks.refresh).toHaveBeenCalled();
  expect((screen.getByRole("checkbox", { name: "Select Ellaine Torres", hidden: true }) as HTMLElement).getAttribute("aria-checked")).toBe("false"); // behind the open dialog
  expect((screen.getByRole("checkbox", { name: "Select Jomar Villanueva", hidden: true }) as HTMLElement).getAttribute("aria-checked")).toBe("true");

  await user.click(screen.getByRole("button", { name: "Fix and retry 1 request" }));
  expect(await screen.findByText("1 new hire · sent to the admin portal as one batch")).toBeTruthy();
  expect(screen.queryByLabelText("Work email for Ellaine Torres")).toBeNull();
  expect((screen.getByLabelText("Work email for Jomar Villanueva") as HTMLInputElement).value).toBe("jomar@brenraphaels.ph");
  expect((within(group("Production Staff")).getByLabelText(/^Role/) as HTMLSelectElement).value).toBe("r2");
  expect(screen.getByRole("button", { name: "Send 1 request" })).toBeTruthy();
});

it("keeps the result open after everything is sent and the selection is empty, and Close ends it", async () => {
  mocks.send.mockResolvedValueOnce({ ok: true, result: { sent: 1, notSent: 0, outcomes: [{ employeeId: 3, name: "Jomar Villanueva", status: "sent", reference: "RQ-0001" }] } });
  render(screenOf());
  await user.click(screen.getByRole("checkbox", { name: "Select Jomar Villanueva" }));
  await user.click(screen.getByRole("button", { name: /Request user accounts/ }));
  await user.selectOptions(await screen.findByLabelText(/^Role/), "r2");
  await user.click(screen.getByRole("button", { name: "Send 1 request" }));
  expect(await screen.findByText("1 request sent")).toBeTruthy();
  expect(screen.queryByRole("region", { name: "Selected new hires" })).toBeNull();
  expect(screen.queryByRole("button", { name: /Fix and retry/ })).toBeNull();
  await user.click(screen.getByRole("button", { name: "Close" }));
  expect(screen.queryByText("1 request sent")).toBeNull();
});

it("blocks a send with a bad email on the hire and does not call the server", async () => {
  await openAll();
  await user.clear(screen.getByLabelText("Work email for Marco Reyes"));
  await user.click(screen.getByRole("button", { name: "Send 2 requests" }));
  expect(screen.getByText("Enter the work email.")).toBeTruthy();
  expect(mocks.send).not.toHaveBeenCalled();
});

it("says 'Select up to 25 at a time' for a bigger selection and shows the server's message when the send is refused", async () => {
  const many = Array.from({ length: 26 }, (_, i) => hire(i + 1, `Hire Number${i}`, "Cook", "2099-01-01")) as never[];
  const { unmount } = render(<OnboardingSelection rows={many}><SelectionBar /><HeaderCheckbox /></OnboardingSelection>);
  await user.click(screen.getByRole("checkbox", { name: /Select all new hires/ }));
  await user.click(screen.getByRole("button", { name: /Request user accounts/ }));
  expect((await screen.findByRole("alert")).textContent).toBe("Select up to 25 at a time.");
  expect(mocks.load).not.toHaveBeenCalled();
  unmount();
  cleanup();
  mocks.send.mockResolvedValueOnce({ ok: false, error: "HRMS could not reach the Portal. Nothing was sent. Please try again in a moment." });
  await openAll();
  await user.click(screen.getByRole("button", { name: "Send 2 requests" }));
  expect((await screen.findByText(/could not reach the Portal/)).textContent).toMatch(/Nothing was sent/);
});

it("says so when the Portal's Roles cannot be loaded", async () => {
  mocks.load.mockResolvedValueOnce({ ok: false, error: "HRMS could not reach the Portal. Nothing was sent. Please try again in a moment." });
  render(screenOf());
  await user.click(screen.getByRole("checkbox", { name: "Select Ellaine Torres" }));
  await user.click(screen.getByRole("button", { name: /Request user accounts/ }));
  expect((await screen.findByRole("alert")).textContent).toMatch(/could not reach the Portal/);
});
