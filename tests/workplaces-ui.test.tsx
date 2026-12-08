// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { WorkplacesTable } from "@/components/workplaces/workplaces-table";
import { AddWorkplace } from "@/components/workplaces/add-workplace";
import type { WorkplaceRow } from "@/lib/workplaces/service";

const actions = vi.hoisted(() => ({ refreshWorkplacesFromPos: vi.fn(), addWorkplace: vi.fn(), renameWorkplace: vi.fn(), setWorkplaceActive: vi.fn() }));
const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("@/app/(hrms)/employee-information/workplaces/actions", () => actions);
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const rows: WorkplaceRow[] = [
  { id: 2, name: "Cainta Branch", source: "pos", type: "Store", isActive: true, employees: 3, syncedAt: "2026-12-08 14:30" },
  { id: 1, name: "Main kitchen", source: "hrms", type: null, isActive: false, employees: 0, syncedAt: null },
];
beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  actions.refreshWorkplacesFromPos.mockResolvedValue({ ok: true, summary: { added: 0, renamed: 0, closed: 0, reopened: 0 } });
  actions.addWorkplace.mockResolvedValue({});
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

it("shows the stored list at once, POS rows read-only and HRMS sites with Rename and Reopen", async () => {
  render(<WorkplacesTable rows={rows} />);
  expect(screen.getByText("Cainta Branch")).toBeTruthy();
  expect(screen.getByText("Store · managed in POS")).toBeTruthy();
  expect(screen.getAllByRole("button", { name: "Rename" })).toHaveLength(1);
  expect(screen.getByRole("button", { name: "Reopen" })).toBeTruthy();
  await waitFor(() => expect(actions.refreshWorkplacesFromPos).toHaveBeenCalledTimes(1));
});

it("reads the POS once on open and never again, and refreshes the page only when something changed", async () => {
  actions.refreshWorkplacesFromPos.mockResolvedValue({ ok: true, summary: { added: 1, renamed: 0, closed: 0, reopened: 0 } });
  const { rerender } = render(<WorkplacesTable rows={rows} />);
  await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
  rerender(<WorkplacesTable rows={[...rows]} />);
  expect(actions.refreshWorkplacesFromPos).toHaveBeenCalledTimes(1);
});

it("says the POS could not be reached and keeps showing the stored list with its date", async () => {
  actions.refreshWorkplacesFromPos.mockResolvedValue({ ok: false, reason: "unreachable" });
  render(<WorkplacesTable rows={rows} />);
  expect(await screen.findByText("Couldn't reach the POS. Showing the list from 2026-12-08 14:30.")).toBeTruthy();
  expect(screen.getByText("Cainta Branch")).toBeTruthy();
  expect(router.refresh).not.toHaveBeenCalled();
});

it("add dialog refuses a bad name without calling the server, and saves a good one", async () => {
  render(<AddWorkplace />);
  await userEvent.click(screen.getByRole("button", { name: /Add workplace/ }));
  await userEvent.type(screen.getByLabelText("Name"), "<b>");
  await userEvent.click(screen.getAllByRole("button", { name: "Add workplace" }).at(-1)!);
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(actions.addWorkplace).not.toHaveBeenCalled();
  await userEvent.clear(screen.getByLabelText("Name"));
  await userEvent.type(screen.getByLabelText("Name"), "Main kitchen");
  await userEvent.click(screen.getAllByRole("button", { name: "Add workplace" }).at(-1)!);
  await waitFor(() => expect(actions.addWorkplace).toHaveBeenCalledWith("Main kitchen"));
});
