// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mocks = vi.hoisted(() => ({ end: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/app/(hrms)/tour-actions", () => ({ endTour: mocks.end }));

import { SidebarProfileFooter } from "@/components/layout/sidebar-profile-footer";
import { StaffProvider } from "@/components/layout/staff-context";
import { TourProvider } from "@/components/tour/tour-provider";
import { MODULES } from "@/lib/modules";

const staff = { id: "u1", name: "Ada Okafor", username: "ada", email: "ada@example.test", role: "HR Officer" };
const user = userEvent.setup();
const pagesFor = (...names: string[]) => MODULES.filter((m) => names.includes(m.name)).map((m) => m.href);

const footer = (eligible: boolean, pages: string[]) => {
  const inner = <StaffProvider staff={staff} permittedPages={pages}><SidebarProfileFooter /></StaffProvider>;
  return eligible ? <TourProvider permittedPages={pages}>{inner}</TourProvider> : inner;
};

beforeEach(() => {
  document.body.innerHTML = "";
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => setTimeout(() => cb(0), 0) as unknown as number);
  vi.stubGlobal("cancelAnimationFrame", (id: number) => clearTimeout(id));
  Element.prototype.scrollIntoView = () => {};
  (Element.prototype as unknown as { hasPointerCapture: () => boolean }).hasPointerCapture = () => false;
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

it("an ineligible account's profile card has no menu and no extra markup, and Log out is there", () => {
  const { container } = render(footer(false, pagesFor("Dashboard")));
  expect(screen.queryByRole("button", { name: "Profile menu" })).toBeNull();
  expect(container.querySelector('[aria-haspopup="menu"]')).toBeNull();
  expect(container.querySelector('[data-tour="profile"]')?.parentElement?.className).toBe("w-full space-y-3");
  expect(screen.getByRole("button", { name: "Log out" })).toBeTruthy();
});

it("an eligible account's card opens a menu with one item and an accurate step count for the Modules held", async () => {
  render(footer(true, pagesFor("Dashboard", "Training")));
  await user.click(screen.getByRole("button", { name: "Profile menu" }));
  const items = screen.getAllByRole("menuitem");
  expect(items).toHaveLength(1);
  expect(items[0].textContent).toContain("Take the tour");
  expect(items[0].textContent).toContain("5 steps · about 1 minute"); // welcome, dashboard, training, bell, profile card
  expect(screen.getByRole("button", { name: "Log out", hidden: true })).toBeTruthy(); // still there, behind the open menu
});

it("the step count follows the Modules held, from 4 to 8", async () => {
  render(footer(true, pagesFor("Offers")));
  await user.click(screen.getByRole("button", { name: "Profile menu" }));
  expect(screen.getByRole("menuitem").textContent).toContain("4 steps");
  cleanup();
  render(footer(true, MODULES.map((m) => m.href)));
  await user.click(screen.getByRole("button", { name: "Profile menu" }));
  expect(screen.getByRole("menuitem").textContent).toContain("8 steps");
});

it("opens from the keyboard with Enter and the item is reachable and chosen with the keyboard", async () => {
  render(footer(true, pagesFor("Dashboard")));
  screen.getByRole("button", { name: "Profile menu" }).focus();
  await user.keyboard("{Enter}");
  expect(await screen.findByRole("menuitem")).toBeTruthy();
  await user.keyboard("{Enter}");
  expect(await screen.findByRole("dialog", { name: "Welcome to HRMS" })).toBeTruthy();
});

it("Take the tour replays the full tour for the Modules held, and Done records the version again as a replay", async () => {
  render(footer(true, pagesFor("Dashboard", "Performance")));
  await user.click(screen.getByRole("button", { name: "Profile menu" }));
  await user.click(screen.getByRole("menuitem"));
  expect(await screen.findByRole("dialog", { name: "Welcome to HRMS" })).toBeTruthy();
  expect(screen.getByText("Step 1 of 5")).toBeTruthy();
  expect(mocks.end).not.toHaveBeenCalled();
  for (let i = 0; i < 4; i++) await user.click(screen.getByRole("button", { name: "Next" }));
  await user.click(screen.getByRole("button", { name: "Done" }));
  expect(mocks.end.mock.calls).toEqual([["completed", true]]);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("a replay can be skipped or closed with Escape, records skipped once, and can be started again", async () => {
  render(footer(true, pagesFor("Dashboard")));
  for (const how of ["skip", "escape"]) {
    await user.click(screen.getByRole("button", { name: "Profile menu" }));
    await user.click(screen.getByRole("menuitem"));
    await screen.findByRole("dialog", { name: "Welcome to HRMS" });
    if (how === "skip") await user.click(screen.getByRole("button", { name: "Skip tour" }));
    else await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  }
  expect(mocks.end.mock.calls).toEqual([["skipped", true], ["skipped", true]]);
});

it("Log out is unchanged: it still asks first", async () => {
  render(footer(true, pagesFor("Dashboard")));
  await user.click(screen.getByRole("button", { name: "Log out" }));
  expect(await screen.findByText("Log out?")).toBeTruthy();
});
