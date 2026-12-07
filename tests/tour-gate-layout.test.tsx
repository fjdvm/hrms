import { expect, it } from "vitest";
import { readFileSync } from "node:fs";

const layout = readFileSync(new URL("../app/(hrms)/layout.tsx", import.meta.url), "utf8");

it("the layout only mounts the tour for an eligible account, behind Suspense with no fallback delay", () => {
  expect(layout).toMatch(/tourEligible\s*&&\s*\(\s*<Suspense fallback=\{null\}>\s*<TourGate/);
});
