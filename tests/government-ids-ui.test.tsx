// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EditSectionButton } from "@/components/employees/edit-section";

const actions = vi.hoisted(() => ({ saveSection: vi.fn(), revealGovernmentIds: vi.fn() }));
vi.mock("@/app/(hrms)/employee-information/[id]/actions", () => actions);
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const user = userEvent.setup();
beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  actions.revealGovernmentIds.mockResolvedValue({ ok: true, values: { sss: "34-1234567-8", philhealth: null, pagibigMid: null, tin: "SSS n/a" } });
  actions.saveSection.mockResolvedValue({ ok: true });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

async function open() {
  render(<EditSectionButton employeeId={9} section="governmentIds" initial={{}} />);
  await user.click(screen.getByRole("button", { name: "Edit Government IDs" }));
  await screen.findByLabelText("SSS number");
}
const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const type = (label: string, value: string) => fireEvent.change(field(label), { target: { value } });

it("opens with the saved numbers dashed, a number saved earlier exactly as saved, and tells the person it is digits only", async () => {
  await open();
  expect(field("SSS number").value).toBe("34-1234567-8");
  expect(field("TIN").value).toBe("SSS n/a");
  expect(field("PhilHealth number").placeholder).toBe("12-345678901-2");
  expect(screen.getAllByText("Digits only. The dashes are added for you.")).toHaveLength(4);
});

it("puts the dashes in as digits are typed in each of the four numbers", async () => {
  await open();
  type("SSS number", "3412345678"); expect(field("SSS number").value).toBe("34-1234567-8");
  type("PhilHealth number", "123456789012"); expect(field("PhilHealth number").value).toBe("12-345678901-2");
  type("Pag-IBIG MID", "123456789012"); expect(field("Pag-IBIG MID").value).toBe("1234-5678-9012");
  type("TIN", "123456789"); expect(field("TIN").value).toBe("123-456-789");
  type("TIN", "123456789012"); expect(field("TIN").value).toBe("123-456-789-012");
  type("SSS number", "34-1234567-"); expect(field("SSS number").value).toBe("34-1234567");
});

it("refuses letters and symbols and wrong lengths with a message beside the field, and sends nothing", async () => {
  await open();
  type("SSS number", "34-123456A-8");
  type("PhilHealth number", "12345");
  type("TIN", "123456789");
  await user.click(screen.getByRole("button", { name: "Save changes" }));
  expect(await screen.findByText("SSS number can only have digits. Dashes are added for you.")).toBeTruthy();
  expect(screen.getByText("PhilHealth number must be 12 digits.")).toBeTruthy();
  expect(actions.saveSection).not.toHaveBeenCalled();
});

it("saves digits only, and a number saved earlier must be replaced before the form saves", async () => {
  await open();
  await user.click(screen.getByRole("button", { name: "Save changes" }));
  expect(await screen.findByText("TIN can only have digits. Dashes are added for you.")).toBeTruthy(); // the earlier "SSS n/a" is refused until fixed
  expect(actions.saveSection).not.toHaveBeenCalled();
  type("TIN", "123456789");
  await user.click(screen.getByRole("button", { name: "Save changes" }));
  await vi.waitFor(() => expect(actions.saveSection).toHaveBeenCalled());
  expect(actions.saveSection).toHaveBeenCalledWith(9, "governmentIds", { sss: "3412345678", philhealth: null, pagibigMid: null, tin: "123456789" }, undefined);
});
