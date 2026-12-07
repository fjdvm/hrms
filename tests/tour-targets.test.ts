import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { sidebarFor } from "@/components/layout/sidebar-nav";
import { MODULES } from "@/lib/modules";
import { tourGroupOf } from "@/lib/tour/groups";
import { TOUR_STEPS } from "@/lib/tour/steps";

const everything = sidebarFor(MODULES.map((m) => m.href)).flatMap((section) => section.items);

it("every Module belongs to one area and every area step outlines tabs of exactly the Modules it needs", () => {
  for (const step of TOUR_STEPS.filter((s) => s.modules)) {
    const tabs = everything.filter((item) => tourGroupOf(item.module) === step.target);
    expect(tabs.length, step.id).toBeGreaterThan(0);
    expect(new Set(tabs.map((tab) => tab.module)), step.id).toEqual(new Set(step.modules));
  }
});

it("the sidebar marks each tab with its area, and the fixed steps have a real element to outline", () => {
  const sidebar = readFileSync(new URL("../components/layout/sidebar.tsx", import.meta.url), "utf8");
  expect(sidebar).toMatch(/data-tour=\{tourGroupOf\(item\.module\)\}/);
  expect(sidebar).toMatch(/<aside data-tour="sidebar"/);
  expect(readFileSync(new URL("../components/layout/header-notifications.tsx", import.meta.url), "utf8")).toMatch(/data-tour="bell"/);
  expect(readFileSync(new URL("../components/layout/sidebar-profile-footer.tsx", import.meta.url), "utf8")).toMatch(/data-tour="profile"/);
});

it("a Staff member's tabs only ever carry areas of the Modules they hold", () => {
  const held = sidebarFor(["/offers", "/training"]).flatMap((s) => s.items);
  expect(new Set(held.map((item) => tourGroupOf(item.module)))).toEqual(new Set(["hiring", "training"]));
});
