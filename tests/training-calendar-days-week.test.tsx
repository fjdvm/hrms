// @vitest-environment jsdom
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TrainingCalendar } from "@/components/training/training-calendar";
import type { TrainingDate } from "@/lib/company-calendar";
import type { CalendarTraining } from "@/lib/trainings";

/**
 * jsdom has no layout, so FullCalendar's week grid cannot draw background events there (the real browser does: see the pull request). This file replaces
 * FullCalendar with a stand-in that hands every event to the calendar's own `eventContent` and `eventClick`, so what the component asks FullCalendar to draw
 * (which events, with which classes, and what is inside them) is tested as it is in the real week view.
 */
type FcEvent = { id: string; display?: string; classNames?: string[]; title: string; extendedProps: Record<string, unknown> };
type FcProps = { events: FcEvent[]; initialView: string; eventContent: (arg: { event: FcEvent }) => ReactNode; eventClick: (arg: { event: FcEvent; el: HTMLElement; jsEvent: { preventDefault: () => void } }) => void };
const captured = vi.hoisted(() => ({ props: undefined as unknown }));
vi.mock("@fullcalendar/react", () => ({
  default: (props: FcProps) => {
    captured.props = props;
    return (
      <div data-testid="fc" data-view={props.initialView}>
        {props.events.map((event) => (
          <div key={event.id} data-event-id={event.id} data-display={event.display ?? "regular"} data-classes={(event.classNames ?? []).join(" ")}
            onClick={(e) => props.eventClick({ event, el: e.currentTarget, jsEvent: { preventDefault: () => {} } })}>
            {props.eventContent({ event })}
          </div>
        ))}
      </div>
    );
  },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => "/training/calendar" }));
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-30T02:00:00Z") }); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

const training = (id: number, title: string, date: string): CalendarTraining => ({ id, title, date, startTime: "13:00", endTime: "15:00", mode: "In person", location: "Main kitchen", trainer: "QA Manager", assigned: 12, status: "Upcoming", rescheduledFrom: null } as CalendarTraining);
const DAYS: TrainingDate[] = [
  { date: "2026-11-30", name: "Bonifacio Day", type: "Holiday", kind: "Regular" },
  { date: "2026-12-05", name: "A working Saturday", type: "Holiday", kind: "Special working" },
  { date: "2026-12-01", name: "Year-end inventory", type: "Closure", kind: null },
];
const week = () => render(<TrainingCalendar state={{ mode: "week", date: "2026-12-02" }} title="30 Nov – 6 Dec 2026" trainings={[training(1, "A training on the holiday itself", "2026-11-30")]} days={DAYS} />);
const eventBox = (id: string) => document.querySelector(`[data-event-id="${id}"]`) as HTMLElement;

describe("the week view as FullCalendar is asked to draw it", () => {
  it("asks for the week grid with one background event per Company calendar date, each an all-day event on its own day", () => {
    week();
    const props = captured.props as FcProps;

    expect(screen.getByTestId("fc").getAttribute("data-view")).toBe("timeGridWeek");
    const days = props.events.filter((event) => event.extendedProps.day);
    expect(days.map((event) => [event.id, event.display])).toEqual([["day-2026-11-30", "background"], ["day-2026-12-05", "background"], ["day-2026-12-01", "background"]]);
    expect(props.events.filter((event) => event.extendedProps.training)).toHaveLength(1);
  });

  it("shades a day off (Holiday, Closure) and does not shade a Special working day", () => {
    week();

    expect(eventBox("day-2026-11-30").getAttribute("data-classes")).toBe("hrms-day-off");
    expect(eventBox("day-2026-12-01").getAttribute("data-classes")).toBe("hrms-day-off");
    expect(eventBox("day-2026-12-05").getAttribute("data-classes")).toBe("hrms-day-working");
  });

  it("puts a muted chip with the name and kind inside each date's event", () => {
    week();

    expect(within(eventBox("day-2026-11-30")).getByText("Bonifacio Day · Holiday").className).toContain("bg-[#efebf4]");
    expect(within(eventBox("day-2026-12-01")).getByText("Year-end inventory · Closure")).toBeTruthy();
    expect(within(eventBox("day-2026-12-05")).getByText("A working Saturday · Special working day")).toBeTruthy();
  });

  it("shows the trainings on a day off normally, as their own events", () => {
    week();
    expect(within(eventBox("1")).getByText("A training on the holiday itself")).toBeTruthy();
    expect(eventBox("1").getAttribute("data-display")).toBe("regular");
  });

  it("is read-only: clicking a date's event opens nothing, and clicking a training still opens its popover", async () => {
    week();

    await userEvent.click(eventBox("day-2026-11-30"));
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent.click(eventBox("1"));
    expect(screen.getByRole("dialog", { name: "A training on the holiday itself, training" })).toBeTruthy();
  });

  it("has no link or button inside a date's event", () => {
    week();
    for (const id of ["day-2026-11-30", "day-2026-12-01", "day-2026-12-05"]) expect(eventBox(id).querySelector("a, button")).toBeNull();
  });
});
