// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CompanyCalendar } from "@/components/performance/company-calendar";
import { CompanyCalendarBodySkeleton } from "@/components/performance/company-calendar-skeleton";
import { FILTER_BAR, FILTER_CHIPS, FILTER_ROW, FILTER_SEARCH, FilterBar } from "@/components/performance/filter-bar";
import { PerformanceListSkeleton } from "@/components/performance/performance-skeleton";
import { PerformanceList } from "@/components/performance/performance-list";
import type { Roster } from "@/lib/performance-evaluations";
import type { Period } from "@/lib/performance-periods";

vi.mock("@/app/(hrms)/performance/actions", () => ({ openEvaluationPeriod: vi.fn(), removeNonWorkingDate: vi.fn(), addNonWorkingDate: vi.fn(), editNonWorkingDate: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
beforeEach(() => { vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const TABS = ["All", "Draft", "In review", "Evaluated"] as const;
const COUNTS = { All: 5, Draft: 2, "In review": 1, Evaluated: 2 };
const classes = (element: Element) => [...element.classList];

function bar(onChange = vi.fn(), onSearch = vi.fn(), active: (typeof TABS)[number] = "All") {
  render(<FilterBar label="Status" tabs={TABS} active={active} counts={COUNTS} onChange={onChange} searchLabel="Search employees" search="" onSearch={onSearch} placeholder="Search employees" />);
  return { onChange, onSearch };
}

describe("the shared filter bar", () => {
  it("shows each chip with its count, marks the active one, and reports a click", async () => {
    const { onChange } = bar(undefined, undefined, "Draft");
    const chips = [...screen.getByRole("group", { name: "Status" }).querySelectorAll("button")];

    expect(chips.map((chip) => chip.textContent)).toEqual(["All 5", "Draft 2", "In review 1", "Evaluated 2"]);
    expect(chips.map((chip) => chip.getAttribute("aria-pressed"))).toEqual(["false", "true", "false", "false"]);
    expect(classes(chips[1])).toEqual(expect.arrayContaining(["border-primary", "text-primary"]));
    await userEvent.click(screen.getByRole("button", { name: "Evaluated 2" }));
    expect(onChange).toHaveBeenCalledWith("Evaluated");
  });

  it("reports what is typed in the search", async () => {
    const { onSearch } = bar();
    await userEvent.type(screen.getByRole("searchbox", { name: "Search employees" }), "ab");
    expect(onSearch).toHaveBeenLastCalledWith("b");
  });

  it("is one row of underline tabs that scrolls sideways when it runs out of room", () => {
    bar();
    const group = screen.getByRole("group", { name: "Status" });

    expect(classes(group)).toEqual(expect.arrayContaining(["flex", "min-w-0", "overflow-x-auto", "border-b"]));
    expect(classes(group)).not.toContain("flex-wrap");
    for (const chip of group.querySelectorAll("button")) expect(classes(chip)).toEqual(expect.arrayContaining(["shrink-0", "whitespace-nowrap"]));
    expect(group.className).toBe(FILTER_CHIPS);
  });

  it("puts the tabs and, under them, the search in one card; the search is full width on a phone and 280 px from sm up", () => {
    bar();
    const search = screen.getByRole("searchbox", { name: "Search employees" }).closest("label") as HTMLElement;
    const container = screen.getByRole("group", { name: "Status" }).parentElement as HTMLElement;

    expect(container.className).toBe(FILTER_BAR);
    expect(classes(container)).toEqual(expect.arrayContaining(["flex-col", "rounded-xl", "border"]));
    expect(search.className).toBe(FILTER_SEARCH);
    expect(classes(search)).toEqual(expect.arrayContaining(["w-full", "sm:w-[280px]"]));
    expect(container.children[0]).toBe(screen.getByRole("group", { name: "Status" }));
    expect(container.children[1].className).toBe(FILTER_ROW);
    expect(search.parentElement).toBe(container.children[1]);
  });
});

describe("where it is used", () => {
  const NOVEMBER: Period = { id: 2, type: "Month", kind: "Company", employeeId: null, start: "2026-11-01", end: "2026-11-30", graceMinutes: 10, name: "November 2026", createdByName: "Ada" };
  const roster: Roster = {
    period: NOVEMBER, tab: "All", rows: [], counts: COUNTS, progress: { evaluated: 0, total: 0, percent: 0 }, notScored: [],
  };
  const group = (name: string) => screen.getByRole("group", { name });

  it("is the Performance list's Status chips and search", () => {
    render(<PerformanceList roster={roster} setup={{ today: "2026-11-16", periods: [NOVEMBER], nonWorkingDates: [], sets: [], kpis: [] }} />);
    expect(group("Status").className).toBe(FILTER_CHIPS);
    expect(group("Status").parentElement?.className).toBe(FILTER_BAR);
    expect(within(group("Status").parentElement as HTMLElement).getByRole("searchbox", { name: "Search employees" }).closest("label")?.className).toBe(FILTER_SEARCH);
  });

  it("is the Company calendar's Type chips and search", () => {
    render(<CompanyCalendar entries={[]} periods={[NOVEMBER]} today="2026-11-16" />);
    expect(group("Type").className).toBe(FILTER_CHIPS);
    expect(group("Type").parentElement?.className).toBe(FILTER_BAR);
    expect(within(group("Type").parentElement as HTMLElement).getByRole("searchbox", { name: "Search dates" }).closest("label")?.className).toBe(FILTER_SEARCH);
  });

  it("has the same row in both skeletons, so nothing shifts when the data arrives", () => {
    const calendar = render(<CompanyCalendarBodySkeleton />);
    expect(calendar.container.querySelector(`[class="${FILTER_BAR}"]`)).toBeTruthy();
    expect(calendar.container.querySelectorAll(`[class="${FILTER_CHIPS}"] > *`)).toHaveLength(4);
    cleanup();
    const list = render(<PerformanceListSkeleton />);
    expect(list.container.querySelector(`[class="${FILTER_BAR}"]`)).toBeTruthy();
    expect(list.container.querySelector(`[class="${FILTER_CHIPS}"]`)?.textContent).toContain("Evaluated");
  });
});
