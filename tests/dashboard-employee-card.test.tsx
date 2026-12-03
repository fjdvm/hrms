// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { KeySummaryCard } from "@/components/dashboard/key-summary-card";
import { cardRowsFor, dashboardRange } from "@/lib/dashboard";

afterEach(cleanup);

const NOW = new Date("2026-10-28T12:05:00Z");
const draw = (employeeCounts?: { total: number; onboarding: number; branches: [] }) => {
  const card = cardRowsFor(["/dashboard", "/employee-information"], { employeeCounts }, dashboardRange(undefined, NOW)).flat().find((c) => c.label === "Total Employee")!;
  render(<KeySummaryCard {...card} />);
};

it("shows the Employee count with the onboarding line beneath it", () => {
  draw({ total: 42, onboarding: 5, branches: [] });
  expect(screen.getByText("42")).toBeTruthy();
  expect(screen.getByText("5 onboarding")).toBeTruthy();
});

it("shows Nothing to show yet, not 0, with no Employee records", () => {
  draw({ total: 0, onboarding: 0, branches: [] });
  expect(screen.getByText("Nothing to show yet")).toBeTruthy();
  expect(screen.queryByText("0")).toBeNull();
});
