// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TrainingCalendar } from "@/components/training/training-calendar";
import type { TrainingDate } from "@/lib/company-calendar";
import type { CalendarTraining } from "@/lib/trainings";
import type { TrainingCalendarState } from "@/lib/training-calendar";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => "/training/calendar" }));
beforeEach(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} }));
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-30T02:00:00Z") });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

const training = (id: number, title: string, date: string): CalendarTraining => ({ id, title, date, startTime: "13:00", endTime: "15:00", mode: "In person", location: "Main kitchen", trainer: "QA Manager", assigned: 12, status: "Upcoming", rescheduledFrom: null } as CalendarTraining);
const TRAININGS = [training(1, "A training on the holiday itself", "2026-11-30"), training(2, "Food safety refresher", "2026-12-02")];
const DAYS: TrainingDate[] = [
  { date: "2026-11-30", name: "Bonifacio Day", type: "Holiday", kind: "Regular" },
  { date: "2026-12-05", name: "A working Saturday", type: "Holiday", kind: "Special working" },
  { date: "2026-12-08", name: "Immaculate Conception", type: "Holiday", kind: "Special non-working" },
  { date: "2026-12-24", name: "Year-end inventory", type: "Closure", kind: null },
];
const WEEK: TrainingCalendarState = { mode: "week", date: "2026-12-02" };
const MONTH: TrainingCalendarState = { mode: "month", date: "2026-12-02" };
const show = (state: TrainingCalendarState, days: TrainingDate[] | undefined = DAYS, extra: { daysUnavailable?: boolean } = {}) =>
  render(<TrainingCalendar state={state} title="Calendar" trainings={TRAININGS} days={days} {...extra} />);
const chip = (date: string) => document.querySelector(`[data-company-calendar-date="${date}"]`) as HTMLElement | null;
const shadedDates = () => [...document.querySelectorAll(".fc-bg-event.hrms-day-off")].map((el) => (el.closest("[data-date]") as HTMLElement).getAttribute("data-date"));

describe("the week view", () => {
  it("still shows the trainings on a day off, normally (the shading and chips of this view are in training-calendar-days-week.test.tsx: jsdom has no layout to draw them)", () => {
    show(WEEK);
    expect(screen.getByText("A training on the holiday itself")).toBeTruthy();
    expect(screen.getByText("Food safety refresher")).toBeTruthy();
  });
});

describe("the month view", () => {
  it("shades each day off's cell and shows the same muted chip, the way the week view does", () => {
    show(MONTH);

    expect(shadedDates().sort()).toEqual(["2026-11-30", "2026-12-08", "2026-12-24"]);
    expect(chip("2026-11-30")?.textContent).toBe("Bonifacio Day · Holiday");
    expect(document.querySelectorAll('[data-company-calendar-date="2026-11-30"]')).toHaveLength(1); // the shading event carries no chip of its own
    expect(chip("2026-12-08")?.textContent).toBe("Immaculate Conception · Holiday");
    expect(chip("2026-12-24")?.textContent).toBe("Year-end inventory · Closure");
    expect(chip("2026-11-30")?.className).toContain("bg-[#efebf4]");
  });

  it("does not shade a Special working day, and keeps the trainings on a day off", () => {
    show(MONTH);

    expect(shadedDates()).not.toContain("2026-12-05");
    expect(chip("2026-12-05")?.textContent).toBe("A working Saturday · Special working day");
    expect(screen.getByText("A training on the holiday itself")).toBeTruthy();
  });
});

describe("read-only, and the page around it", () => {
  it("has no link, button or edit action on a chip, and clicking one opens nothing", async () => {
    show(MONTH);
    const holiday = chip("2026-11-30") as HTMLElement;

    expect(holiday.querySelector("a, button")).toBeNull();
    expect(holiday.closest("a[href], button, [tabindex]")).toBeNull(); // nothing to tab to or follow
    await userEvent.click(holiday);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("link", { name: /edit/i })).toBeNull();
  });

  it("still opens a training's popover when the training is clicked", async () => {
    show(WEEK);
    await userEvent.click(screen.getByText("Food safety refresher"));
    expect(screen.getByRole("dialog", { name: "Food safety refresher, training" })).toBeTruthy();
  });

  it("says in the legend that holidays and closures come from the Company calendar", () => {
    show(WEEK);
    expect(screen.getByRole("list", { name: "Legend" }).textContent).toContain("Holidays and closures come from the Company calendar.");
  });

  it("shows no chip or shading with no dates, and says so when the dates could not be loaded", () => {
    const { unmount } = show(WEEK, []);
    expect(document.querySelector("[data-company-calendar-date]")).toBeNull();
    expect(shadedDates()).toEqual([]);
    expect(screen.getByRole("list", { name: "Legend" }).textContent).not.toContain("could not be loaded");
    unmount();

    show(WEEK, [], { daysUnavailable: true });
    expect(screen.getByRole("list", { name: "Legend" }).textContent).toContain("They could not be loaded just now.");
  });

  it("works without the prop at all, as before", () => {
    render(<TrainingCalendar state={WEEK} title="Calendar" trainings={TRAININGS} />);
    expect(screen.getByText("Food safety refresher")).toBeTruthy();
    expect(document.querySelector("[data-company-calendar-date]")).toBeNull();
  });
});
