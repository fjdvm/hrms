import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { tabFromParam } from "@/components/attendance/attendance-tab";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("Attendance page tab", () => {
  it("is read on the server from a module that is not client-only", () => {
    // A function exported from a "use client" file is only a client reference on the server: calling it
    // there throws "Attempted to call tabFromParam() from the server", and the whole page fails to load.
    expect(read("components/attendance/attendance-tab.ts")).not.toMatch(/^\s*["']use client["']/);
    expect(read("app/(hrms)/attendance/page.tsx")).toMatch(/import \{[^}]*\btabFromParam\b[^}]*\} from "@\/components\/attendance\/attendance-tab"/);
  });

  it("defaults to the imports tab and accepts only the known tabs", () => {
    expect(tabFromParam("without")).toBe("without");
    expect(["imports", "x", undefined, ""].map(tabFromParam)).toEqual(["imports", "imports", "imports", "imports"]);
  });
});
