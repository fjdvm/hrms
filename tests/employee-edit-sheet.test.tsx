// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EditSectionButton } from "@/components/employees/edit-section";
import { NO_SHIFT_NOTICE, hasNoShift, initialValues, type FormValues } from "@/lib/employee-edit-form";
import type { EmployeeDetail } from "@/lib/employees";

const actions = vi.hoisted(() => ({ saveSection: vi.fn(), revealGovernmentIds: vi.fn() }));
vi.mock("@/app/(hrms)/employee-information/[id]/actions", () => actions);
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

beforeEach(() => { vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }); });
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

const EMPLOYMENT: FormValues = {
  position: "Branch Cashier", department: "", branch: "Cainta branch", employmentType: "Full-time", startDate: "2026-12-13",
  probationEndDate: "", reportsTo: "Paolo Garcia", schedule: "Mon-Fri", shiftStart: "", shiftEnd: "", workingDays: "",
};
const WITH_SHIFT: FormValues = { ...EMPLOYMENT, shiftStart: "08:00", shiftEnd: "17:00", workingDays: "1,2,3,4,5" };

async function open(initial: FormValues, section: "employment" | "personal" = "employment") {
  render(<EditSectionButton employeeId={9} section={section} initial={initial} subject="E2E Recovery Verify · BR-EMP-0009" />);
  await userEvent.click(screen.getByRole("button", { name: section === "employment" ? "Edit Employment" : "Edit Personal information" }));
  return screen.getByRole("dialog");
}
const has = (el: Element, ...names: string[]) => names.forEach((name) => expect(el.classList.contains(name), `${name} on <${el.tagName.toLowerCase()}>`).toBe(true));
const setTime = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });

describe("the no-shift warning", () => {
  it("shows when the shift is empty and not when a shift is set", async () => {
    const empty = await open(EMPLOYMENT);
    expect(within(empty).getByRole("note").textContent).toBe(NO_SHIFT_NOTICE);
    cleanup();
    const set = await open(WITH_SHIFT);
    expect(within(set).queryByRole("note")).toBeNull();
  });

  it("appears and disappears as the shift is typed", async () => {
    const dialog = await open(EMPLOYMENT);
    expect(within(dialog).getByRole("note")).toBeTruthy();

    setTime(within(dialog).getByLabelText("Shift start"), "08:00");
    expect(within(dialog).queryByRole("note")).toBeNull();

    setTime(within(dialog).getByLabelText("Shift start"), "");
    expect(within(dialog).getByRole("note").textContent).toBe(NO_SHIFT_NOTICE);

    await userEvent.click(within(dialog).getByLabelText("Working days"));
    await userEvent.click(screen.getByRole("checkbox", { name: "Mon" }));
    await userEvent.keyboard("{Escape}");
    expect(within(dialog).queryByRole("note")).toBeNull();
  });

  it("is a rule about empty shift fields only", () => {
    expect(hasNoShift(EMPLOYMENT)).toBe(true);
    expect(hasNoShift({ ...EMPLOYMENT, shiftStart: "  " })).toBe(true);
    expect(hasNoShift(WITH_SHIFT)).toBe(false);
    expect(hasNoShift({ ...EMPLOYMENT, shiftEnd: "17:00" })).toBe(false);
    expect(hasNoShift({ ...EMPLOYMENT, workingDays: "1" })).toBe(false);
  });

  it("does not appear on the other sections", async () => {
    const dialog = await open({ name: "E2E Recovery Verify", birthday: "", sex: "", civilStatus: "", mobile: "", email: "e2e@example.test", homeAddress: "" }, "personal");
    expect(within(dialog).queryByRole("note")).toBeNull();
  });
});

describe("the fields", () => {
  it("shows a chevron on Working days, which opens a list, and none on the plain text fields", async () => {
    const dialog = await open(WITH_SHIFT);
    const days = within(dialog).getByLabelText("Working days");
    expect(days.querySelector("svg")).toBeTruthy();
    expect(within(dialog).getByLabelText(/Position/).parentElement?.querySelector("svg")).toBeNull();
    await userEvent.click(days);
    expect(screen.getAllByRole("checkbox")).toHaveLength(7);
  });

  it("says Not set in an empty Department", async () => {
    const dialog = await open(EMPLOYMENT);
    expect(within(dialog).getByLabelText("Department").getAttribute("placeholder")).toBe("Not set");
  });

  it("gives text, date, time and select fields one height, width and shape", async () => {
    const dialog = await open(WITH_SHIFT);
    const fields = [/Position/, /Department/, /Branch/, /Employment type/, /Start date/, /Probation ends/, /Reports to/, /Work schedule/, "Shift start", "Shift end", "Working days", "Effective date"]
      .map((label) => within(dialog).getByLabelText(label));
    expect(fields).toHaveLength(12);
    for (const field of fields) has(field, "h-[40px]", "w-full", "min-w-0", "max-w-full", "appearance-none", "rounded-lg", "shadow-none");
  });

  it("starts Probation ends from the saved date, the same value the profile card shows", async () => {
    const detail = { employment: { ...EMPLOYMENT, probationEndDate: "2027-06-13", shiftStart: null, shiftEnd: null, workingDays: null }, contract: { contractType: "Full-time" } } as unknown as EmployeeDetail;
    const dialog = await open(initialValues("employment", detail));
    expect(within(dialog).getByLabelText(/Probation ends/)).toHaveProperty("value", "2027-06-13");
  });
});

describe("the bottom sheet on a phone", () => {
  it("is anchored to the bottom edge below sm, rounded only at the top, and a centred dialog from sm up", async () => {
    const dialog = await open(WITH_SHIFT);
    has(dialog, "max-sm:bottom-0", "max-sm:left-0", "max-sm:top-auto", "max-sm:w-full", "max-sm:max-w-none", "max-sm:translate-x-0", "max-sm:translate-y-0", "max-sm:rounded-b-none", "max-sm:rounded-t-2xl", "max-sm:max-h-[92dvh]");
    has(dialog, "flex", "flex-col", "overflow-hidden", "max-w-[580px]", "sm:rounded-2xl");
    // the base dialog's own padding and gap would otherwise inset the header and footer lines and add a gap under the header
    has(dialog, "p-0!", "sm:p-0!", "gap-0!");
  });

  it("keeps the header and the footer out of the scrolling fields", async () => {
    const dialog = await open(WITH_SHIFT);
    const scroller = within(dialog).getByLabelText(/Position/).closest(".overflow-y-auto") as HTMLElement;
    expect(scroller).toBeTruthy();
    const footer = within(dialog).getByRole("button", { name: "Save changes" }).parentElement as HTMLElement;
    has(footer, "shrink-0");
    expect(scroller.contains(footer)).toBe(false);
    expect(scroller.contains(within(dialog).getByRole("heading", { name: "Edit employment" }))).toBe(false);
  });

  it("has a visible close button that closes the sheet without saving", async () => {
    const dialog = await open(WITH_SHIFT);
    await userEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(actions.saveSection).not.toHaveBeenCalled();
  });
});
