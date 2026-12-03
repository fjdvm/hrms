// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EmergencyContact } from "@/components/employees/employee-sections";
import { EditSectionButton } from "@/components/employees/edit-section";
import type { FormValues } from "@/lib/employee-edit-form";

const actions = vi.hoisted(() => ({ saveSection: vi.fn(), revealGovernmentIds: vi.fn() }));
vi.mock("@/app/(hrms)/employee-information/[id]/actions", () => actions);
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

beforeEach(() => { vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }); });
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

const FULL = { firstName: "Maria", middleName: "Dela Cruz", lastName: "Santos", relationship: "Parent", mobile: "09171234567" };
const OLD = { firstName: "Marites Torres", middleName: null as string | null, lastName: null as string | null, relationship: "Parent", mobile: "09181112222" };

async function open(initial: FormValues) {
  render(<EditSectionButton employeeId={9} section="emergencyContact" initial={initial} />);
  await userEvent.click(screen.getByRole("button", { name: "Edit Emergency contact" }));
  return screen.getByRole("dialog");
}

describe("the Emergency contact card", () => {
  it("shows First, Middle and Last name, then Relationship and Mobile", () => {
    render(<EmergencyContact contact={FULL} />);
    const card = screen.getByLabelText("Emergency contact");
    const labels = within(card).getAllByText(/^(First name|Middle name|Last name|Relationship|Mobile)$/).map(e => e.textContent);
    expect(labels).toEqual(["First name", "Middle name", "Last name", "Relationship", "Mobile"]);
    ["Maria", "Dela Cruz", "Santos", "Parent", "09171234567"].forEach(v => expect(within(card).getByText(v)).toBeTruthy());
  });

  it("shows a dash for a missing Middle name and a gap for a missing Last name", () => {
    render(<EmergencyContact contact={OLD} />);
    const card = screen.getByLabelText("Emergency contact");
    expect(within(card).getByText("—")).toBeTruthy();
    expect(within(card).getByText("Not provided yet")).toBeTruthy();
  });
});

describe("the Edit emergency contact dialog", () => {
  it("edits all five fields and saves a changed Last name", async () => {
    actions.saveSection.mockResolvedValue({ ok: true });
    const dialog = await open(FULL);
    ["First name", "Middle name", "Last name", "Relationship", "Mobile"].forEach(l => expect(within(dialog).getByLabelText(new RegExp(`^${l}`))).toBeTruthy());
    const last = within(dialog).getByLabelText(/^Last name/);
    await userEvent.clear(last);
    await userEvent.type(last, "Reyes");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));
    expect(actions.saveSection).toHaveBeenCalledWith(9, "emergencyContact", { lastName: "Reyes" }, undefined);
  });

  it("marks the missing Last name of an old contact without blocking the save", async () => {
    actions.saveSection.mockResolvedValue({ ok: true });
    const dialog = await open({ firstName: "Marites Torres", middleName: "", lastName: "", relationship: "Parent", mobile: "09181112222" });
    expect(within(dialog).getByText("Add the last name when you have it.")).toBeTruthy();
    expect(within(dialog).getByLabelText(/^Last name/).className).toContain("border-amber-500");
    await userEvent.type(within(dialog).getByLabelText(/^First name/), " Jr");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));
    expect(within(dialog).queryByText("Last name is required.")).toBeNull();
    expect(actions.saveSection).toHaveBeenCalledWith(9, "emergencyContact", { firstName: "Marites Torres Jr" }, undefined);
  });

  it("requires a Last name on a new contact and rejects invalid characters", async () => {
    const dialog = await open({ firstName: "", middleName: "", lastName: "", relationship: "", mobile: "" });
    await userEvent.type(within(dialog).getByLabelText(/^First name/), "Mar1a");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));
    expect(within(dialog).getByText("Use letters, spaces, apostrophes, hyphens and periods only.")).toBeTruthy();
    expect(within(dialog).getByText("Last name is required.")).toBeTruthy();
    expect(actions.saveSection).not.toHaveBeenCalled();
  });
});
