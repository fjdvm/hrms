// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { OnboardingRowActions } from "@/components/employees/onboarding-row-actions";

beforeEach(() => { vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("shows one ⋮ button that opens an Actions modal with the row's buttons stacked inside", async () => {
  const request = vi.fn();
  render(
    <OnboardingRowActions name="Ellaine Torres" employeeNumber="BR-EMP-0058" accountState="Not requested">
      <button type="button" onClick={request}>Request user account</button>
      <button type="button">No account needed</button>
    </OnboardingRowActions>,
  );
  expect(screen.getAllByRole("button")).toHaveLength(1);
  expect(screen.queryByText("Request user account")).toBeNull();

  await userEvent.click(screen.getByRole("button", { name: "Actions for Ellaine Torres" }));
  const modal = screen.getByRole("dialog", { name: "Actions" });
  expect(within(modal).getByText("Ellaine Torres · BR-EMP-0058 · Not requested")).toBeTruthy();
  expect(within(modal).getAllByRole("button").map((button) => button.textContent)).toEqual(["Request user account", "No account needed", "Close"]);
  await userEvent.click(within(modal).getByRole("button", { name: "Request user account" }));
  expect(request).toHaveBeenCalledOnce();

  await userEvent.click(within(modal).getByRole("button", { name: "Close" }));
  expect(screen.queryByRole("dialog")).toBeNull();
});
