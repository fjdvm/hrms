// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { DetailWidget } from "@/components/dashboard/detail-widget";
import { dashboardLayoutFor, dashboardRange } from "@/lib/dashboard";

afterEach(cleanup);

const NOW = new Date("2026-10-28T12:05:00Z");
const draw = (branches: { branch: string; count: number }[]) => {
  const total = branches.reduce((sum, b) => sum + b.count, 0);
  const layout = dashboardLayoutFor(["/dashboard", "/employee-information"], { employeeCounts: { total, onboarding: 0, branches } }, dashboardRange(undefined, NOW), NOW);
  render(<DetailWidget {...layout.rows.flat().find((w) => w.id === "branch-distribution")!} />);
};

it("titles the widget Branch Distribution with a headline and each Branch with its count", () => {
  draw([{ branch: "Main Branch", count: 4 }, { branch: "Antipolo", count: 2 }]);
  expect(screen.getByText("Branch Distribution")).toBeTruthy();
  expect(screen.getByText("Main Branch has the most Employees")).toBeTruthy();
  expect(screen.getByText("Antipolo (2)")).toBeTruthy();
  expect(screen.queryByText(/Department/)).toBeNull();
});

it("shows Nothing to show yet with no Employees", () => {
  draw([]);
  expect(screen.getByText("Nothing to show yet")).toBeTruthy();
});
