// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CompanyCalendar } from "@/components/performance/company-calendar";
import { CompanyCalendarBodySkeleton } from "@/components/performance/company-calendar-skeleton";
import { NonWorkingDateDialog } from "@/components/performance/non-working-date-dialog";
import { NAME_CHARACTERS_MESSAGE } from "@/lib/performance-period-messages";
import type { CalendarEntry, Period } from "@/lib/performance-periods";

const actions = vi.hoisted(() => ({ addNonWorkingDate: vi.fn(), editNonWorkingDate: vi.fn(), removeNonWorkingDate: vi.fn() }));
vi.mock("@/app/(hrms)/performance/actions", () => actions);
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  for (const action of Object.values(actions)) action.mockResolvedValue({ ok: true });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

const entry = (id: number, date: string, name: string, over: Partial<CalendarEntry> = {}): CalendarEntry => ({
  id, date, name, type: "Holiday", kind: "Regular", source: "system", estimated: false, notes: null, addedByName: "HRMS", addedOn: "2026-11-03", ...over,
});
const BONIFACIO = entry(1, "2026-11-30", "Bonifacio Day");
const IMMACULATE = entry(2, "2026-12-08", "Immaculate Conception", { kind: "Special non-working" });
const EID = entry(3, "2026-03-20", "Eid'l Fitr", { estimated: true });
const EDSA = entry(4, "2026-02-25", "EDSA Revolution Anniversary", { kind: "Special working" });
const INVENTORY = entry(5, "2026-12-31", "Year-end inventory", { type: "Closure", kind: null, source: "manual", addedByName: "Ada Okafor", addedOn: "2026-11-10", notes: "Stock count" });
const ALL = [EID, EDSA, BONIFACIO, IMMACULATE, INVENTORY];
const period = (id: number, name: string, start: string, end: string): Period => ({ id, type: "Month", kind: "Company", employeeId: null, start, end, graceMinutes: 10, name, createdByName: "Ada" });
const PERIODS = [period(1, "November 2026", "2026-11-01", "2026-11-30"), period(2, "December 2026", "2026-12-01", "2026-12-31")];
const calendar = (entries: CalendarEntry[] = ALL) => render(<CompanyCalendar entries={entries} periods={PERIODS} today="2026-11-16" />);
const rowOf = (name: string) => screen.getByText(name, { selector: "span" }).closest('[role="row"]') as HTMLElement;
const cells = (name: string) => within(rowOf(name)).getAllByRole("cell").map((cell) => cell.textContent);
const classes = (element: Element) => [...element.classList];

describe("the Add non-working date dialog", () => {
  const add = (entries: CalendarEntry[] = ALL) => render(<NonWorkingDateDialog defaultOpen entries={entries} periods={PERIODS} />);
  const kindGroup = () => screen.queryByRole("group", { name: "Holiday kind" });

  it("shows the Holiday kind choice, Regular first and chosen, only while the type is Holiday", async () => {
    add();
    const group = kindGroup() as HTMLElement;

    expect([...group.querySelectorAll("button")].map((button) => [button.textContent, button.getAttribute("aria-pressed")])).toEqual([["Regular", "true"], ["Special non-working", "false"], ["Special working", "false"]]);
    expect(screen.getByText("A holiday set by law. Counted as a non-working date.")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Closure" }));
    expect(kindGroup()).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Other" }));
    expect(kindGroup()).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Holiday" }));
    expect(kindGroup()).toBeTruthy();
  });

  it("says what each kind means under the choice", async () => {
    add();
    await userEvent.click(screen.getByRole("button", { name: "Special non-working" }));
    expect(screen.getByText(/special day declared by proclamation/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Special working" }));
    expect(screen.getByText(/people still work: it stays a scheduled day/)).toBeTruthy();
    expect(screen.queryByText("A holiday set by law. Counted as a non-working date.")).toBeNull();
  });

  it("marks Type, Holiday kind, Date and Name as required and Notes as optional", () => {
    add();
    for (const label of ["Type", "Holiday kind", "Date", "Name"]) {
      const text = screen.getByText(label, { selector: "label, span" });
      expect(text.textContent).toContain("*");
    }
    expect(screen.getByText("Notes (optional)")).toBeTruthy();
    expect(screen.getByLabelText(/^Notes/).getAttribute("aria-required")).toBeNull();
  });

  it("sends the chosen kind with a Holiday, and none with a Closure or Other", async () => {
    add();
    await userEvent.click(screen.getByRole("button", { name: "Special working" }));
    await userEvent.type(screen.getByLabelText(/^Name/), "Saturday make-up day");
    await pickDate(/November 21st/);
    await userEvent.click(screen.getByRole("button", { name: "Add date" }));
    await waitFor(() => expect(actions.addNonWorkingDate).toHaveBeenCalledWith({ date: "2026-11-21", name: "Saturday make-up day", type: "Holiday", kind: "Special working", notes: null }));

    cleanup();
    actions.addNonWorkingDate.mockClear();
    add();
    await userEvent.click(screen.getByRole("button", { name: "Special non-working" }));
    await userEvent.click(screen.getByRole("button", { name: "Closure" }));
    await userEvent.type(screen.getByLabelText(/^Name/), "Inventory");
    await pickDate(/November 22nd/);
    await userEvent.click(screen.getByRole("button", { name: "Add date" }));
    await waitFor(() => expect(actions.addNonWorkingDate).toHaveBeenCalledWith({ date: "2026-11-22", name: "Inventory", type: "Closure", kind: null, notes: null }));
  });

  it("rejects a name with characters that do not belong, and does not save it", async () => {
    add();
    await userEvent.type(screen.getByLabelText(/^Name/), "Day<b>");
    await pickDate(/November 21st/);

    expect(screen.getByRole("alert").textContent).toBe(NAME_CHARACTERS_MESSAGE);
    expect((screen.getByRole("button", { name: "Add date" }) as HTMLButtonElement).disabled).toBe(true);
    expect(actions.addNonWorkingDate).not.toHaveBeenCalled();
  });

  /** The date picker is a calendar popover that opens on November 2026: the tests pick a day of it by its label, as the other calendar tests do. */
  async function pickDate(day: RegExp) {
    await userEvent.click(screen.getByRole("button", { name: /^Date/ }));
    await userEvent.click(within(screen.getByRole("grid")).getByRole("button", { name: day }));
  }
});

describe("editing a date", () => {
  it("opens an Edit dialog for a seeded date as for any other, with its kind chosen, and saves it", async () => {
    calendar();
    await userEvent.click(screen.getByRole("button", { name: "Edit Immaculate Conception" }));

    expect(screen.getByRole("heading", { name: "Edit non-working date" })).toBeTruthy();
    const group = screen.getByRole("group", { name: "Holiday kind" });
    expect(within(group).getByRole("button", { name: "Special non-working" }).getAttribute("aria-pressed")).toBe("true");
    await userEvent.click(within(group).getByRole("button", { name: "Special working" }));
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(actions.editNonWorkingDate).toHaveBeenCalledWith(2, { date: "2026-12-08", name: "Immaculate Conception", type: "Holiday", kind: "Special working", notes: null }));
  });

  it("keeps a seeded date's kind when only its name is changed, and removes a seeded date after confirming", async () => {
    calendar();
    await userEvent.click(screen.getByRole("button", { name: "Edit Eid'l Fitr" }));
    await userEvent.clear(screen.getByLabelText(/^Name/));
    await userEvent.type(screen.getByLabelText(/^Name/), "Eid'l Fitr (announced)");
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(actions.editNonWorkingDate).toHaveBeenCalledWith(3, expect.objectContaining({ name: "Eid'l Fitr (announced)", kind: "Regular", type: "Holiday" })));

    await userEvent.click(screen.getByRole("button", { name: "Remove Bonifacio Day" }));
    await userEvent.click(screen.getByRole("button", { name: "Remove date" }));
    await waitFor(() => expect(actions.removeNonWorkingDate).toHaveBeenCalledWith(1));
  });
});

describe("the list", () => {
  it("reads the Type column as 'Holiday · kind', and a Closure as Closure", () => {
    calendar();
    expect(cells("Bonifacio Day")[2]).toBe("Holiday · Regular");
    expect(cells("Immaculate Conception")[2]).toBe("Holiday · Special non-working");
    expect(cells("EDSA Revolution Anniversary")[2]).toBe("Holiday · Special working");
    expect(cells("Year-end inventory")[2]).toBe("Closure");
  });

  it("says Set by HRMS under a seeded date, Estimated while it is an estimate, and who added a date HR added", () => {
    calendar();
    expect(cells("Bonifacio Day")[0]).toBe("Mon 30 Nov 2026Set by HRMS");
    expect(cells("Eid'l Fitr")[0]).toBe("Fri 20 Mar 2026Set by HRMS · Estimated");
    expect(cells("Year-end inventory")[0]).toBe("Thu 31 Dec 2026Added 10 Nov by Ada Okafor");
  });

  it("drops the Estimated mark once the date has been edited (the edit clears it)", () => {
    calendar([{ ...EID, estimated: false }]);
    expect(cells("Eid'l Fitr")[0]).toBe("Fri 20 Mar 2026Set by HRMS");
  });

  it("shows a Special working date but says it is still a scheduled day, and says that of no other date", () => {
    calendar();
    expect(cells("EDSA Revolution Anniversary")[1]).toBe("EDSA Revolution AnniversaryStill a scheduled day");
    expect(cells("Bonifacio Day")[1]).toBe("Bonifacio Day");
    expect(cells("Year-end inventory")[1]).toBe("Year-end inventoryStock count");
  });

  it("has the Special working sentence in the summary and the yearly-list note under the table", () => {
    calendar();
    expect(screen.getByText(/Special working days are listed but still count as scheduled days\./)).toBeTruthy();
    expect(screen.getByText("HRMS added the Philippine holidays for 2026 from a maintained holiday library. Eid'l Fitr and Eid'l Adha are estimates until they are announced: correct them here, and add any one-off day when it is proclaimed. Dates added by HRMS can be edited or removed.")).toBeTruthy();
    expect(screen.getByText(/A date that falls in a submitted evaluation doesn’t change that evaluation/)).toBeTruthy();
  });

  it("has no yearly-list note when HRMS set no date", () => {
    calendar([INVENTORY]);
    expect(screen.queryByText(/maintained holiday library/)).toBeNull();
  });
});

describe("on a phone", () => {
  it("draws the one table as one card of date rows, without a second copy of the text", () => {
    calendar([BONIFACIO]);
    const table = screen.getByRole("table");

    expect(screen.getAllByText("Bonifacio Day")).toHaveLength(1);
    expect(screen.getAllByText("Holiday · Regular")).toHaveLength(1);
    expect(screen.getAllByText("November 2026")).toHaveLength(1);
    expect(classes(table)).toEqual(expect.arrayContaining(["max-sm:block", "max-sm:min-w-0", "max-sm:whitespace-normal"]));
    expect(classes(table)).not.toContain("sm:table-fixed");
    expect(classes(table.querySelector("thead") as Element)).toContain("max-sm:hidden");
    expect(classes(table.querySelector("tbody") as Element)).toContain("max-sm:block");
    expect(classes(table.closest("div.max-sm\\:border") as Element)).toEqual(expect.arrayContaining(["max-sm:rounded-xl", "max-sm:border", "max-sm:bg-card"]));
  });

  it("lays a row out as the date and its source with the status on the right, then the name, then type, periods and who it applies to, then the actions", () => {
    calendar([BONIFACIO]);
    const row = rowOf("Bonifacio Day");
    const order = [...row.children].map((cell) => ({ text: cell.textContent, order: classes(cell).find((name) => /^max-sm:order-\d$/.test(name)) }));

    expect(classes(row)).toEqual(expect.arrayContaining(["max-sm:flex", "max-sm:flex-wrap"]));
    expect(order.map((cell) => cell.order)).toEqual(["max-sm:order-1", "max-sm:order-3", "max-sm:order-4", "max-sm:order-6", "max-sm:order-5", "max-sm:order-2", "max-sm:order-7"]);
    const byOrder = [...order].sort((a, b) => Number(a.order?.slice(-1)) - Number(b.order?.slice(-1))).map((cell) => cell.text);
    expect(byOrder).toEqual(["Mon 30 Nov 2026Set by HRMS", "Upcoming", "Bonifacio Day", "Holiday · Regular", "November 2026", "Everyone", "EditRemove"]);
  });

  it("keeps the table a table to a screen reader, and Edit and Remove on every row", () => {
    calendar();
    expect(screen.getAllByRole("columnheader")).toHaveLength(7);
    expect(screen.getAllByRole("row")).toHaveLength(ALL.length + 1);
    expect(screen.getAllByRole("button", { name: /^Edit / })).toHaveLength(ALL.length);
    expect(screen.getAllByRole("button", { name: /^Remove / })).toHaveLength(ALL.length);
  });

  it("makes the Add date button full width, and the loading page the same shape", () => {
    render(<NonWorkingDateDialog defaultOpen={false} entries={[]} periods={[]} />);
    expect(classes(screen.getByRole("button", { name: "Add date" }))).toEqual(expect.arrayContaining(["max-sm:w-full", "max-sm:basis-full"]));
    cleanup();
    const { container } = render(<CompanyCalendarBodySkeleton />);
    expect(container.querySelectorAll(".max-sm\\:hidden").length).toBeGreaterThan(0);
  });
});
