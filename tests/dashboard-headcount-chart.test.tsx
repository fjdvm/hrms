// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { HeadcountTrendChart } from "@/components/dashboard/headcount-trend-chart";
import { buildHeadcountTrend } from "@/lib/dashboard-headcount";

afterEach(cleanup);

const data = buildHeadcountTrend({
  period: { start: "2026-12-01", end: "2026-12-03", phrase: "this month" },
  before: 41, joiners: 5, later: 2,
  months: [34, 36, 38, 39, 41, 46].map((total, i) => ({ month: ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"][i], total })),
})!;

it("shows the headline, the five figures with their notes, Leavers as Not tracked yet, and six bars", () => {
  render(<HeadcountTrendChart data={data} />);
  expect(screen.getByText("Headcount grew by 5 this month.")).toBeTruthy();
  for (const text of ["Starting headcount", "41", "Before 1 Dec", "Joiners", "Started this month", "Ending headcount", "46", "2 starting later", "Net change", "End minus start", "Not recorded"]) {
    expect(screen.getAllByText(text).length, text).toBeGreaterThan(0);
  }
  expect(screen.getAllByText("+5")).toHaveLength(2);
  expect(screen.getByText("Not tracked yet")).toBeTruthy();
  expect(screen.queryByText("0")).toBeNull();
  const bars = within(screen.getByRole("list", { name: "Ending headcount by month" })).getAllByRole("listitem");
  expect(bars.map((li) => li.textContent)).toEqual(["34Jul", "36Aug", "38Sep", "39Oct", "41Nov", "46Dec"]);
});

it("draws the current month at full strength and the others lighter, scaled to the tallest", () => {
  render(<HeadcountTrendChart data={data} />);
  const bars = screen.getAllByRole("listitem").map((li) => li.querySelector<HTMLElement>("[style]")!);
  expect(bars.map((b) => b.className.includes("opacity-45"))).toEqual([true, true, true, true, true, false]);
  expect(bars.at(-1)!.style.height).toBe("100%");
  expect(parseFloat(bars[0].style.height)).toBeCloseTo((34 / 46) * 100, 1);
});
