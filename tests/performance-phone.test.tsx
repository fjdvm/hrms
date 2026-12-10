// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ImportPosSalesDialog } from "@/components/performance/import-pos-sales-dialog";
import { PerformanceHeader } from "@/components/performance/performance-header";
import { PerformanceList } from "@/components/performance/performance-list";
import { PerformanceSkeleton, PerformanceListSkeleton, PeriodSelectorSkeleton } from "@/components/performance/performance-skeleton";
import { PeriodSelector } from "@/components/performance/period-selector";
import { TopSalesBody } from "@/components/performance/top-sales-parts";
import { TopSalesHeader, TopSalesSkeleton } from "@/components/performance/top-sales-skeleton";
import { TopSalesMonthSelector } from "@/components/performance/top-sales-month-selector";
import { FILTER_BAR } from "@/components/performance/filter-bar";
import { PageHeader } from "@/components/hiring/parts";
import { PERFORMANCE_NOTE } from "@/lib/performance-list";
import type { Roster, RosterRow } from "@/lib/performance-evaluations";
import type { Period } from "@/lib/performance-periods";
import type { TopSales } from "@/lib/performance-top-sales";

vi.mock("@/app/(hrms)/performance/actions", () => ({
  openEvaluationPeriod: vi.fn(), previewPosSales: vi.fn(), confirmPosImport: vi.fn(), loadPosLinks: vi.fn(), linkPosCashier: vi.fn(), unlinkPosAccount: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => "/performance" }));
beforeEach(() => { vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const classes = (element: Element | null | undefined) => [...(element?.classList ?? [])];
const OUTLINE = "h-auto rounded-lg border-[#e6e1ee] px-[14px] py-[9px] shadow-none";
const NOVEMBER: Period = { id: 2, type: "Month", kind: "Company", employeeId: null, start: "2026-11-01", end: "2026-11-30", graceMinutes: 10, name: "November 2026", createdByName: "Ada" };
const SETUP = { today: "2026-11-16", periods: [NOVEMBER], nonWorkingDates: [], sets: [], kpis: [] };

/** The header as the page builds it: the period picker, Import POS sales, Company calendar and KPI setup. */
const header = () => render(
  <PerformanceHeader>
    <PeriodSelector selectedId={2} setup={SETUP} />
    <ImportPosSalesDialog goLiveDate="2026-10-01" today="2026-11-16" />
    <Button asChild variant="outline" className={OUTLINE}><Link href="/performance/calendar">Company calendar</Link></Button>
    <Button asChild variant="outline" className={OUTLINE}><Link href="/performance/kpis">KPI setup</Link></Button>
  </PerformanceHeader>,
);

describe("the header on a phone", () => {
  it("gives the title and subtitle the whole row below sm, and leaves them beside the buttons from sm up", () => {
    header();
    const title = screen.getByRole("heading", { name: "Performance" }).closest("div.min-w-0") as HTMLElement;

    expect(title.textContent).toContain("Weighted scores per evaluation period");
    expect(classes(title)).toEqual(expect.arrayContaining(["flex-1", "max-sm:basis-full"]));
  });

  it("makes the period picker the whole row, with the three buttons wrapping under it in the frame's order", () => {
    header();
    const picker = screen.getByRole("button", { name: "Evaluation period" });
    const row = picker.parentElement as HTMLElement;

    expect(classes(row)).toEqual(expect.arrayContaining(["flex", "flex-wrap", "max-sm:w-full"]));
    expect(classes(picker)).toEqual(expect.arrayContaining(["max-sm:w-full", "max-sm:justify-start"]));
    expect(picker.textContent).toContain("November 2026");
    expect([...row.children].map((child) => child.textContent?.trim())).toEqual(["November 2026", "Import POS sales", "Company calendar", "KPI setup"]);
  });

  it("styles Import POS sales as an outline button like its neighbours: same height, radius, border and padding", () => {
    header();
    const mine = classes(screen.getByRole("button", { name: "Import POS sales" }));
    const neighbour = classes(screen.getByRole("link", { name: "Company calendar" }));

    for (const name of OUTLINE.split(" ")) {
      expect(mine, name).toContain(name);
      expect(neighbour, name).toContain(name);
    }
    expect(mine).toContain("border");
  });

  it("is the same row for another page's header only when asked: PageHeader stays as it was unless stacked", () => {
    render(<PageHeader title="Hiring" subtitle="Applicants"><button>Add</button></PageHeader>);
    expect(classes(screen.getByRole("heading", { name: "Hiring" }).closest("div.min-w-0"))).not.toContain("max-sm:basis-full");
  });
});

describe("the loading page", () => {
  const row = (container: HTMLElement) => container.querySelector('[aria-busy="true"] > div.flex-wrap, [aria-busy="true"] > div:first-child') as HTMLElement;

  it("has the same blocks as the loaded page, in the same order: header, progress, Top sales, chips and search, the list and its note", () => {
    const { container } = render(<PerformanceSkeleton />);
    const page = container.firstElementChild as HTMLElement;

    expect(page.getAttribute("aria-busy")).toBe("true");
    expect([...page.children].length).toBe(5);
    expect(page.children[2].getAttribute("aria-label")).toBe("Loading top sales");
    expect(page.children[3].className).toBe(FILTER_BAR);
    expect(page.children[4].textContent).toContain(PERFORMANCE_NOTE);
    expect(row(container)).toBeTruthy();
  });

  it("uses the same header as the loaded page, with a block for each button (including Import attendance) as wide as the button and the picker the whole row on a phone", () => {
    const { container } = render(<PerformanceSkeleton />);
    const buttons = container.querySelector("div.max-sm\\:w-full") as HTMLElement;

    expect(screen.getByRole("heading", { name: "Performance" })).toBeTruthy();
    expect([...buttons.children].length).toBe(5);
    expect(classes(buttons.children[0])).toContain("max-sm:w-full");
    expect([...buttons.children].every((child) => classes(child).includes("h-[38px]"))).toBe(true);
    cleanup();
    const { container: alone } = render(<PeriodSelectorSkeleton />);
    expect(classes(alone.firstElementChild)).toEqual(expect.arrayContaining(["h-[38px]", "w-[150px]", "max-sm:w-full"]));
  });

  it("draws five list rows (the Figma Loading frame) of the loaded row's height, and the same note under them", () => {
    const { container } = render(<PerformanceListSkeleton />);
    const list = container.children[3] as HTMLElement; // after the progress card, Top sales and the chips

    expect(list.querySelectorAll("div.h-\\[55px\\]")).toHaveLength(5);
    expect(list.textContent).toContain(PERFORMANCE_NOTE);
    expect(list.querySelector(".h-\\[28px\\]")?.textContent).toContain("Employee");
  });

  it("draws the Top sales card with the loaded card's structure: the panel, then a title, a header row and four rows", () => {
    const { container } = render(<TopSalesSkeleton />);

    expect(container.querySelectorAll("div.h-\\[55px\\]")).toHaveLength(4);
    expect(container.querySelector("div.h-\\[45px\\]")?.textContent).toContain("Branch");
    expect(classes(container.querySelector("div.md\\:flex-nowrap"))).toEqual(expect.arrayContaining(["flex", "flex-wrap", "items-start"]));
  });
});

describe("the progress note", () => {
  const row = (id: number, name: string, extra: Partial<RosterRow> = {}): RosterRow => ({
    employeeId: id, employeeNumber: `BR-EMP-00${id}`, name, position: "Cashier", branch: "Cainta branch", status: "Draft",
    shift: { start: "06:00", end: "14:00", workingDays: [1, 2, 3, 4, 5, 6] }, attendance: { imported: true, confirmedNone: false, openIssues: 0 }, weightSet: null,
    score: { outcome: "scored", value: 90 }, kpis: [], scheduledDays: 26, excusedDays: 0, rating: 80, ...extra,
  });
  const roster = (notScored: Roster["notScored"] = []): Roster => ({
    period: NOVEMBER, tab: "All", rows: [row(1, "Maria Santos"), row(2, "Carlo Ramos")], counts: { All: 2, Draft: 2, "In review": 0, Evaluated: 0 },
    progress: { evaluated: 0, total: 2, percent: 0 }, notScored,
  });

  it("is one callout beside its text on a phone: no left bar or padding, a grey box that takes the whole row", () => {
    render(<PerformanceList roster={roster()} setup={SETUP} />);
    const card = screen.getByTestId("progress-percent").closest("div.flex-wrap") as HTMLElement;
    const note = screen.getByText(/Employees whose evaluation is submitted and locked/).parentElement as HTMLElement;

    expect(card.children).toHaveLength(2);
    expect(classes(note)).toEqual(expect.arrayContaining(["max-sm:border-l-0", "max-sm:bg-muted", "max-sm:rounded-lg", "max-sm:basis-full", "max-sm:p-[12px]", "max-sm:min-w-0"]));
    expect(classes(card.children[0])).toContain("max-sm:w-full");
  });

  it("keeps a desktop's divider and padding, and puts the warning for anyone not scored inside the same callout", () => {
    render(<PerformanceList roster={roster([{ employeeId: 2, employeeNumber: "BR-EMP-002", name: "Carlo Ramos" }])} setup={SETUP} />);
    const note = screen.getByText(/Employees whose evaluation is submitted and locked/).parentElement as HTMLElement;

    expect(classes(note)).toEqual(expect.arrayContaining(["border-l", "pl-lg"]));
    expect(note.contains(screen.getByTestId("not-scored"))).toBe(true);
  });
});

describe("the evaluation list on a phone", () => {
  it("is its own card with the note under it, as in the mobile frame, and still scrolls sideways inside that card", () => {
    render(<PerformanceList roster={{ period: NOVEMBER, tab: "All", rows: [], counts: { All: 0, Draft: 0, "In review": 0, Evaluated: 0 }, progress: { evaluated: 0, total: 0, percent: 0 }, notScored: [] } as Roster} setup={SETUP} />);
    expect(screen.getByText(/Attendance records are used only to compute scores/)).toBeTruthy();
    cleanup();

    const full: Roster = { period: NOVEMBER, tab: "All", rows: [{ employeeId: 1, employeeNumber: "BR-EMP-001", name: "Maria Santos", position: "Cashier", branch: "Cainta branch", status: "Draft", shift: { start: "06:00", end: "14:00", workingDays: [1] }, attendance: { imported: true, confirmedNone: false, openIssues: 0 }, weightSet: null, score: { outcome: "scored", value: 90 }, kpis: [], scheduledDays: 26, excusedDays: 0, rating: 80 } as RosterRow], counts: { All: 1, Draft: 1, "In review": 0, Evaluated: 0 }, progress: { evaluated: 0, total: 1, percent: 0 }, notScored: [] };
    render(<PerformanceList roster={full} setup={SETUP} />);
    const table = screen.getByRole("table");
    const card = table.closest("div.max-sm\\:border") as HTMLElement;

    expect(classes(card)).toEqual(expect.arrayContaining(["max-sm:rounded-xl", "max-sm:border", "max-sm:bg-card"]));
    expect(classes(table)).toContain("min-w-[900px]");
    expect(classes(table.parentElement)).toContain("overflow-auto");
    expect(card.parentElement?.lastElementChild?.textContent).toContain(PERFORMANCE_NOTE);
  });
});

describe("Top sales on a phone", () => {
  const person = (rank: number, id: number, name: string, sales: number) => ({ rank, employeeId: id, employeeNumber: `BR-EMP-000${id}`, name, netSales: sales, orders: 120, presentDays: 20, alsoSoldAt: [] });
  const data: TopSales = {
    month: "2026-11", range: { from: "2026-11-01", to: "2026-11-30" }, positionDate: "2026-11-16", provisional: false, overall: [person(1, 1, "Maria Santos", 48250)],
    branches: [{ branch: "Cainta branch", mapped: true, ranking: [person(1, 1, "Maria Santos", 48250), person(2, 5, "Liza Bautista", 41900)] }, { branch: "Antipolo branch", mapped: true, ranking: [person(1, 6, "Carlo Ramos", 44120), person(2, 7, "Mia Rivera", 39300)] }],
    notShown: { unlinkedAccounts: 0, notCashiers: 0 },
  };

  it("puts the month selector on a row of its own under the title, filling it (and sharing it with the Provisional badge when there is one)", () => {
    render(<TopSalesHeader title="Top sales · November 2026"><TopSalesMonthSelector choices={[{ value: "2026-11", label: "November 2026" } as never]} selected="2026-11" /></TopSalesHeader>);
    const selector = screen.getByRole("button", { name: "Top sales month" });
    const title = screen.getByText("Top sales · November 2026").closest("div.min-w-0") as HTMLElement;

    expect(classes(selector)).toEqual(expect.arrayContaining(["max-sm:flex-1", "max-sm:min-w-[180px]", "max-sm:justify-start"]));
    expect(classes(title)).toContain("max-sm:basis-full");
    expect(classes(selector.parentElement)).toContain("flex-wrap");
  });

  it("scrolls the by-branch table sideways inside its own section, so nothing is cut off at the page edge", () => {
    render(<Card className="overflow-hidden"><TopSalesBody data={data} /></Card>);
    const section = screen.getByRole("region", { name: "Top by branch" });

    expect(classes(section)).toEqual(expect.arrayContaining(["min-w-0", "flex-1", "overflow-x-auto"]));
    expect(classes(within(section).getByRole("table"))).toContain("min-w-[640px]");
    expect(within(section).getAllByRole("row")).toHaveLength(1 + 4);
    expect(classes(section.parentElement)).toContain("flex-wrap");
  });
});
