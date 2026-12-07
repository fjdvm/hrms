// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mocks = vi.hoisted(() => ({ end: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/app/(hrms)/tour-actions", () => ({ endTour: mocks.end }));

import { Tour } from "@/components/tour/tour";
import { TOUR_STEPS } from "@/lib/tour/steps";

const user = userEvent.setup();
const steps = TOUR_STEPS.filter((step) => ["welcome", "notifications", "closing"].includes(step.id));
const rect = (x: number, y: number, width: number, height: number) => ({ x, y, width, height, top: y, left: x, right: x + width, bottom: y + height, toJSON() {} }) as DOMRect;

beforeEach(() => {
  document.body.innerHTML = "";
  for (const target of ["sidebar", "bell", "profile"]) {
    const el = document.createElement("div");
    el.dataset.tour = target;
    el.getBoundingClientRect = () => rect(10, 10, 200, 40);
    document.body.append(el);
  }
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => setTimeout(() => cb(0), 0) as unknown as number);
  vi.stubGlobal("cancelAnimationFrame", (id: number) => clearTimeout(id));
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

const next = () => user.click(screen.getByRole("button", { name: /^(Next|Done)$/ }));

it("opens by itself on step 1 as a dialog named by its title, announcing the step number", () => {
  render(<Tour steps={steps} />);
  const dialog = screen.getByRole("dialog", { name: "Welcome to HRMS" });
  expect(dialog.getAttribute("aria-modal")).toBe("true");
  expect(screen.getByText("Step 1 of 3").getAttribute("aria-live")).toBe("polite");
  expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
  expect(screen.getByRole("button", { name: "Next" })).toBeTruthy();
  expect(mocks.end).not.toHaveBeenCalled(); // nothing is recorded just by opening
});

it("Next and Back walk the steps; Back shows from step 2 and Next reads Done on the last", async () => {
  render(<Tour steps={steps} />);
  await next();
  expect(screen.getByRole("dialog", { name: "Notifications" })).toBeTruthy();
  expect(screen.getByText("Step 2 of 3")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Back" }));
  expect(screen.getByText("Step 1 of 3")).toBeTruthy();
  await next(); await next();
  expect(screen.getByText("Step 3 of 3")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
  expect(screen.getByRole("button", { name: "Done" })).toBeTruthy();
});

it("Done records completed once and closes the tour", async () => {
  render(<Tour steps={steps} />);
  await next(); await next(); await next();
  expect(mocks.end).toHaveBeenCalledTimes(1);
  expect(mocks.end).toHaveBeenCalledWith("completed");
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("Skip tour and Escape each record skipped once, from any step", async () => {
  render(<Tour steps={steps} />);
  await next();
  await user.click(screen.getByRole("button", { name: "Skip tour" }));
  expect(mocks.end.mock.calls).toEqual([["skipped"]]);
  expect(screen.queryByRole("dialog")).toBeNull();
  cleanup(); mocks.end.mockClear();
  render(<Tour steps={steps} />);
  await user.keyboard("{Escape}");
  expect(mocks.end.mock.calls).toEqual([["skipped"]]);
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("arrow keys move between steps, never past either end, and finishing with the arrow records completed", async () => {
  render(<Tour steps={steps} />);
  await user.keyboard("{ArrowLeft}");
  expect(screen.getByText("Step 1 of 3")).toBeTruthy();
  await user.keyboard("{ArrowRight}");
  expect(screen.getByText("Step 2 of 3")).toBeTruthy();
  await user.keyboard("{ArrowLeft}");
  expect(screen.getByText("Step 1 of 3")).toBeTruthy();
  await user.keyboard("{ArrowRight}{ArrowRight}{ArrowRight}");
  expect(mocks.end.mock.calls).toEqual([["completed"]]);
});

it("keeps focus inside the callout: it starts on Next and Tab and Shift+Tab wrap around", async () => {
  render(<Tour steps={steps} />);
  const dialog = screen.getByRole("dialog");
  const nextButton = screen.getByRole("button", { name: "Next" });
  const skip = screen.getByRole("button", { name: "Skip tour" });
  expect(document.activeElement).toBe(nextButton);
  await user.tab();
  expect(document.activeElement).toBe(skip);
  expect(dialog.contains(document.activeElement)).toBe(true);
  await user.tab({ shift: true });
  expect(document.activeElement).toBe(nextButton);
  await user.tab({ shift: true });
  expect(dialog.contains(document.activeElement)).toBe(true);
  await user.tab(); await user.tab(); await user.tab();
  expect(dialog.contains(document.activeElement)).toBe(true);
});

it("never changes the page and uses no animation or rounded container", async () => {
  const before = window.location.href;
  render(<Tour steps={steps} />);
  await next(); await next();
  expect(window.location.href).toBe(before);
  expect(document.querySelector("a")).toBeNull();
  const html = document.body.innerHTML;
  expect(html).not.toMatch(/animate-|transition|duration-/);
  expect(screen.getByRole("dialog").className).not.toMatch(/\brounded/);
});

it("still shows a centred callout when the outlined element is not on the page", () => {
  document.body.innerHTML = "";
  render(<Tour steps={steps} />);
  expect(screen.getByRole("dialog", { name: "Welcome to HRMS" })).toBeTruthy();
});

it("a step for an area outlines every tab of it together", async () => {
  document.body.innerHTML = "";
  for (const [y, h] of [[100, 40], [140, 40], [220, 40]]) {
    const el = document.createElement("div");
    el.dataset.tour = "hiring";
    el.getBoundingClientRect = () => rect(10, y, 200, h);
    document.body.append(el);
  }
  const hiring = TOUR_STEPS.filter((step) => step.id === "hiring");
  render(<Tour steps={hiring} />);
  await new Promise((resolve) => setTimeout(resolve, 5));
  const outline = document.querySelector<HTMLElement>("[data-tour-outline]")!;
  expect(outline.style.top).toBe("94px");
  expect(outline.style.height).toBe("172px");
});

it("a What's new tour says so on every step and otherwise behaves the same", async () => {
  render(<Tour steps={steps} whatsNew />);
  expect(screen.getByText("What’s new · Step 1 of 3")).toBeTruthy();
  await next();
  expect(screen.getByText("What’s new · Step 2 of 3")).toBeTruthy();
  await user.keyboard("{Escape}");
  expect(mocks.end.mock.calls).toEqual([["skipped"]]);
});
