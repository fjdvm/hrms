// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mocks = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock("@/app/(hrms)/employee-onboarding/actions", () => ({ loadAccountRequestStatus: mocks.load, remindAdmin: vi.fn(), cancelRequest: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

import { ClickableRow } from "@/components/employees/onboarding-clickable-row";
import { OnboardingRowActions } from "@/components/employees/onboarding-row-actions";
import { RequestStatusPanel } from "@/components/employees/request-status-panel";

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  mocks.load.mockResolvedValue({ ok: false, error: "Not loaded in this test" });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

const table = (children: React.ReactNode) => render(<table><tbody>{children}</tbody></table>);

it("opens the request panel when its row is clicked, with no View request button in the row", async () => {
  table(
    <ClickableRow id="employee-3" label="Open Rafael Santiago">
      <td>Rafael Santiago</td>
      <td><RequestStatusPanel employee={{ id: 3, name: "Rafael Santiago", requestReference: "RQ-0003" }} fromRow /></td>
    </ClickableRow>,
  );
  expect(screen.queryByRole("button")).toBeNull();
  await userEvent.click(screen.getByText("Rafael Santiago"));
  expect(await screen.findByRole("dialog", { name: "User account request" })).toBeTruthy();
  expect(mocks.load).toHaveBeenCalledWith(3);
});

it("opens the actions modal from the row, and from Enter on the focused row, but not from a click on the row's checkbox", async () => {
  table(
    <ClickableRow id="employee-1" label="Open Ellaine Torres">
      <td data-row-ignore><input type="checkbox" aria-label="Select Ellaine Torres" /></td>
      <td>Ellaine Torres</td>
      <td>
        <OnboardingRowActions name="Ellaine Torres" employeeNumber="BR-EMP-0058" accountState="Not requested">
          <button type="button">Request user account</button>
        </OnboardingRowActions>
      </td>
    </ClickableRow>,
  );
  await userEvent.click(screen.getByRole("checkbox", { name: "Select Ellaine Torres" }));
  expect(screen.queryByRole("dialog")).toBeNull();

  await userEvent.click(screen.getByText("Ellaine Torres"));
  const modal = screen.getByRole("dialog", { name: "Actions" });
  expect(within(modal).getByRole("button", { name: "Request user account" })).toBeTruthy();
  await userEvent.click(within(modal).getByRole("button", { name: "Close" }));
  expect(screen.queryByRole("dialog")).toBeNull();

  screen.getByRole("row", { name: "Open Ellaine Torres" }).focus();
  await userEvent.keyboard("{Enter}");
  expect(screen.getByRole("dialog", { name: "Actions" })).toBeTruthy();
});
