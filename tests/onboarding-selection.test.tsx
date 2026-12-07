// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
vi.mock("@/app/(hrms)/employee-onboarding/actions", () => ({ loadAccountRequestOptions: vi.fn(), sendAccountRequests: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import { HeaderCheckbox, OnboardingSelection, RowCheckbox, SelectionBar } from "@/components/employees/onboarding-selection";

afterEach(cleanup);
const user = userEvent.setup();
const hires = [
  { id: 1, name: "Ellaine Torres", position: "Branch Cashier", actions: ["request"] }, { id: 2, name: "Marco Reyes", position: "Branch Cashier", actions: ["request"] },
  { id: 3, name: "Jomar Villanueva", position: "Production Staff", actions: ["request"] }, { id: 4, name: "Rafael Santiago", position: "Cook", actions: ["remind"] },
] as never[];
const screenOf = (rows = hires) => (
  <OnboardingSelection rows={rows}>
    <SelectionBar />
    <HeaderCheckbox />
    {(rows as { id: number; name: string; actions: string[] }[]).filter((r) => r.actions.includes("request")).map((r) => <RowCheckbox key={r.id} id={r.id} name={r.name} />)}
  </OnboardingSelection>
);
const header = () => screen.getByRole("checkbox", { name: /Select all new hires/ });

it("shows no bar until someone is picked, then the count and positions, and Clear empties it", async () => {
  render(screenOf());
  expect(screen.queryByRole("region", { name: "Selected new hires" })).toBeNull();
  await user.click(screen.getByRole("checkbox", { name: "Select Ellaine Torres" }));
  await user.click(screen.getByRole("checkbox", { name: "Select Marco Reyes" }));
  await user.click(screen.getByRole("checkbox", { name: "Select Jomar Villanueva" }));
  const bar = screen.getByRole("region", { name: "Selected new hires" });
  expect(bar.textContent).toContain("3 selected");
  expect(bar.textContent).toContain("Branch Cashier 2 · Production Staff 1");
  await user.click(screen.getByRole("button", { name: "Clear" }));
  expect(screen.queryByRole("region", { name: "Selected new hires" })).toBeNull();
  expect(screen.getByRole("checkbox", { name: "Select Ellaine Torres" }).getAttribute("aria-checked")).toBe("false");
});

it("the header picks every selectable hire in view, shows mixed for some, and clears them all", async () => {
  render(screenOf());
  expect(header().getAttribute("aria-checked")).toBe("false");
  await user.click(screen.getByRole("checkbox", { name: "Select Ellaine Torres" }));
  expect(header().getAttribute("aria-checked")).toBe("mixed");
  await user.click(header());
  for (const name of ["Ellaine Torres", "Marco Reyes", "Jomar Villanueva"]) expect(screen.getByRole("checkbox", { name: `Select ${name}` }).getAttribute("aria-checked")).toBe("true");
  expect(screen.getByRole("region", { name: "Selected new hires" }).textContent).toContain("3 selected");
  await user.click(header());
  expect(screen.queryByRole("region", { name: "Selected new hires" })).toBeNull();
});

it("a Position filter narrows the view: the header only picks those hires and others are not counted", async () => {
  const { rerender } = render(screenOf());
  await user.click(header());
  expect(screen.getByRole("region", { name: "Selected new hires" }).textContent).toContain("3 selected");
  rerender(screenOf(hires.filter((h) => (h as { position: string }).position === "Branch Cashier")));
  expect(screen.getByRole("region", { name: "Selected new hires" }).textContent).toContain("2 selected");
  expect(screen.getByRole("region", { name: "Selected new hires" }).textContent).not.toContain("Production Staff");
});
