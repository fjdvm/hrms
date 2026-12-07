// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mocks = vi.hoisted(() => ({ end: vi.fn(async () => ({ ok: true })) }));
vi.mock("@/app/(hrms)/tour-actions", () => ({ endTour: mocks.end }));

import { createSidebarStore, SidebarStoreContext } from "@/components/tour/sidebar-control";
import { Tour } from "@/components/tour/tour";
import { isNarrow, narrowLayout } from "@/lib/tour/geometry";
import { TOUR_STEPS } from "@/lib/tour/steps";

const user = userEvent.setup();
const steps = TOUR_STEPS.filter((s) => ["welcome", "notifications", "closing"].includes(s.id));
const rect = (x: number, y: number, width: number, height: number) => ({ x, y, width, height, top: y, left: x, right: x + width, bottom: y + height, toJSON() {} }) as DOMRect;
const setWidth = (width: number, height = 700) => { Object.assign(window, { innerWidth: width, innerHeight: height }); };

function drawer(isMobile: boolean, startOpen = false) {
  const setOpenMobile = vi.fn();
  const store = createSidebarStore();
  const state = { isMobile, openMobile: startOpen, setOpenMobile: (open: boolean) => { setOpenMobile(open); state.openMobile = open; store.set({ ...state }); } };
  store.set({ ...state });
  return { store, setOpenMobile };
}
const withDrawer = (store: ReturnType<typeof createSidebarStore>, ui: React.ReactNode) => <SidebarStoreContext.Provider value={store}>{ui}</SidebarStoreContext.Provider>;

beforeEach(() => {
  document.body.innerHTML = "";
  const place: Record<string, DOMRect> = { sidebar: rect(0, 0, 280, 700), bell: rect(320, 10, 40, 40), profile: rect(10, 600, 260, 90) };
  for (const target of Object.keys(place)) {
    const el = document.createElement("div");
    el.dataset.tour = target;
    el.getBoundingClientRect = () => place[target];
    document.body.append(el);
  }
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => setTimeout(() => cb(0), 0) as unknown as number);
  vi.stubGlobal("cancelAnimationFrame", (id: number) => clearTimeout(id));
});
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); setWidth(1024, 768); });

const next = () => user.click(screen.getByRole("button", { name: /^(Next|Done)$/ }));

it("a phone is the sidebar's own drawer breakpoint, and the callout goes to the top only when the element would be under it", () => {
  expect(isNarrow({ width: 767, height: 700 })).toBe(true);
  expect(isNarrow({ width: 768, height: 700 })).toBe(false);
  const viewport = { width: 375, height: 700 };
  const size = { width: 351, height: 190 };
  expect(narrowLayout({ hole: null, viewport, size })).toBe("bottom");
  expect(narrowLayout({ hole: { x: 0, y: 0, width: 280, height: 700 }, viewport, size })).toBe("top");
  expect(narrowLayout({ hole: { x: 320, y: 10, width: 40, height: 40 }, viewport, size })).toBe("bottom");
  expect(narrowLayout({ hole: { x: 10, y: 600, width: 260, height: 90 }, viewport, size })).toBe("top");
});

it("on a phone the callout is fixed along the bottom, full width, with no pointer; on the bell step it stays at the bottom", async () => {
  setWidth(375);
  render(<Tour steps={steps} />);
  await user.click(screen.getByRole("button", { name: "Next" })); // welcome -> notifications
  const dialog = screen.getByRole("dialog", { name: "Notifications" });
  await waitFor(() => expect(dialog.style.bottom).toBe("12px"));
  expect(dialog.dataset.tourLayout).toBe("bottom");
  expect(dialog.style.left).toBe("12px");
  expect(dialog.style.right).toBe("12px");
  expect(dialog.style.bottom).toBe("12px");
  expect(dialog.style.top).toBe("");
  expect(dialog.className).not.toMatch(/w-\[min\(260px/);
  expect(document.querySelector("[data-tour-pointer]")).toBeNull();
});

it("a sidebar step on a phone puts the callout at the top so it never covers the element", async () => {
  setWidth(375);
  render(<Tour steps={steps} />);
  await waitFor(() => expect(screen.getByRole("dialog", { name: "Welcome to HRMS" }).dataset.tourLayout).toBe("top"));
});

it("the desktop layout is unchanged: a floating callout beside its element, never fixed to an edge", async () => {
  setWidth(1024, 768);
  render(<Tour steps={steps} />);
  const dialog = screen.getByRole("dialog", { name: "Welcome to HRMS" });
  await waitFor(() => expect(dialog.style.left).toMatch(/^\d+px$/)); // placed beside the sidebar once measured
  expect(dialog.dataset.tourLayout).toBe("floating");
  expect(dialog.style.right).toBe("");
  expect(dialog.className).toMatch(/w-\[min\(260px/);
});

it("on a phone a sidebar step opens the drawer, the bell step closes it, and the next sidebar step opens it again", async () => {
  setWidth(375);
  const { store, setOpenMobile } = drawer(true);
  render(withDrawer(store, <Tour steps={steps} />));
  await waitFor(() => expect(setOpenMobile.mock.calls).toEqual([[true]])); // welcome
  await next();
  await waitFor(() => expect(setOpenMobile.mock.calls).toEqual([[true], [false]])); // notifications is in the header
  await next();
  await waitFor(() => expect(setOpenMobile.mock.calls).toEqual([[true], [false], [true]])); // the profile card is in the drawer
  await next(); // Done
  expect(setOpenMobile.mock.calls.at(-1)).toEqual([false]); // the tour closes what it opened
});

it("skipping or Escape on a sidebar step closes the drawer the tour opened", async () => {
  setWidth(375);
  const { store, setOpenMobile } = drawer(true);
  render(withDrawer(store, <Tour steps={steps} />));
  await waitFor(() => expect(setOpenMobile.mock.calls).toEqual([[true]]));
  await user.keyboard("{Escape}");
  expect(setOpenMobile.mock.calls).toEqual([[true], [false]]);
});

it("a drawer the person already had open is left open, and a desktop never touches it", async () => {
  setWidth(375);
  const open = drawer(true, true);
  render(withDrawer(open.store, <Tour steps={steps} />));
  await waitFor(() => expect(screen.getByRole("dialog").style.left).toMatch(/px$/)); // measured and placed before anything is checked
  await next();
  await user.keyboard("{Escape}");
  expect(open.setOpenMobile).not.toHaveBeenCalled();
  cleanup();
  setWidth(1024);
  const desk = drawer(false);
  render(withDrawer(desk.store, <Tour steps={steps} />));
  await waitFor(() => expect(screen.getByRole("dialog").style.left).toMatch(/px$/)); // measured and placed before anything is checked
  await next();
  await next();
  expect(desk.setOpenMobile).not.toHaveBeenCalled();
});

it("under reduced motion the tour runs no animation or transition of its own", () => {
  setWidth(375);
  render(<Tour steps={steps} />);
  expect(document.body.innerHTML).not.toMatch(/animate-|transition|duration-/);
});
