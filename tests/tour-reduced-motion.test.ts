import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const source = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

it("the drawer the tour opens and the profile menu turn their animations and transitions off under reduced motion", () => {
  const sidebar = source("components/layout/sidebar.tsx");
  expect(sidebar).toMatch(/animate-in slide-in-from-left duration-300 motion-reduce:animate-none motion-reduce:transition-none/);
  expect(sidebar).toMatch(/animate-in fade-in duration-200 motion-reduce:animate-none motion-reduce:transition-none/);
  expect(source("components/tour/profile-tour-menu.tsx")).toMatch(/motion-reduce:animate-none motion-reduce:transition-none/);
});

it("none of the tour's own files declares an animation or a transition", () => {
  for (const file of ["tour.tsx", "callout.tsx", "spotlight.tsx", "tour-provider.tsx", "sidebar-control.tsx"]) {
    expect(source(`components/tour/${file}`), file).not.toMatch(/animate-|\btransition-|\btransition\b|duration-|@keyframes/);
  }
});
