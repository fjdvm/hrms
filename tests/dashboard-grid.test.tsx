// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { DashboardGrid } from "@/components/dashboard/dashboard-grid";
import { dashboardLayoutFor, dashboardRange } from "@/lib/dashboard";

afterEach(cleanup);

const NOW = new Date("2026-10-28T12:05:00Z");
const ALL = ["/dashboard", "/job-postings", "/applicants", "/interviews", "/offers", "/employee-information", "/training"];

/** What the Dashboard draws, top to bottom, with each card and widget reduced to its label or id. */
function drawnOrder(pages: string[]): string[] {
  const layout = dashboardLayoutFor(pages, {}, dashboardRange(undefined, NOW), NOW);
  const { container } = render(
    <DashboardGrid
      layout={layout}
      card={(card) => <div key={card.label} data-drawn={card.label} />}
      widget={(widget) => <div key={widget.id} data-drawn={widget.id} />}
    />,
  );
  return [...container.querySelectorAll("[data-drawn]")].map((el) => el.getAttribute("data-drawn")!);
}

it("draws every card in one row, then the action, upcoming and applicant rows, for Staff holding every Module", () => {
  expect(drawnOrder(ALL)).toEqual([
    "Open jobs", "Applicants", "Interviews this week", "Offer acceptance", "Total Employee",
    "hiring-pipeline", "needs-attention",
    "upcoming-interviews", "upcoming-events", "recent-activity",
    "applicants-by-job", "applicant-sources", "branch-distribution",
  ]);
});

it("puts the action row above the upcoming row", () => {
  const order = drawnOrder(ALL);
  expect(order.indexOf("needs-attention")).toBeLessThan(order.indexOf("upcoming-interviews"));
});
