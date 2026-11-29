import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The holiday library is about 12 MB and must never reach a browser. A file marked "use client" is bundled for the browser along with everything it
 * imports, except what sits behind a "use server" file (the browser only gets a stub for its actions). This walks those imports from every client
 * file and fails if one can reach the holiday module, the file that fills the calendar from it, or the library itself.
 */
const root = join(__dirname, "..");
const FORBIDDEN = new Set(["lib/ph-holidays.ts", "lib/calendar-fill.ts"]);
const sources = (directory: string): string[] => readdirSync(directory).flatMap((name) => {
  const path = join(directory, name);
  if (name === "node_modules" || name.startsWith(".")) return [];
  return statSync(path).isDirectory() ? sources(path) : /\.(ts|tsx)$/.test(name) ? [path] : [];
});
const directive = (text: string, name: string) => new RegExp(`^\\s*(?:(?:/\\*[\\s\\S]*?\\*/|//[^\\n]*)\\s*)*["']${name}["']`).test(text);

/** Value imports only: `import type` and `export type` are erased and never reach a bundle. */
function importsOf(text: string): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(/(?:^|\n)\s*(?:import|export)\s+(?!type\b)(?:[^"'`;]*?\sfrom\s+)?["']([^"']+)["']/g)) found.push(match[1]);
  for (const match of text.matchAll(/import\(\s*["']([^"']+)["']\s*\)/g)) found.push(match[1]);
  return found;
}

function resolve(from: string, specifier: string): string | undefined {
  const base = specifier.startsWith("@/") ? join(root, specifier.slice(2)) : specifier.startsWith(".") ? join(dirname(from), specifier) : undefined;
  if (!base) return undefined;
  return [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")].find((path) => existsSync(path) && statSync(path).isFile());
}

/** What a browser bundle can pull in from the given client file: the files it reaches, and any package named "date-holidays". */
function reachable(entry: string) {
  const seen = new Set<string>();
  const packages = new Set<string>();
  const walk = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    const text = readFileSync(file, "utf8");
    if (directive(text, "use server")) return;
    for (const specifier of importsOf(text)) {
      const next = resolve(file, specifier);
      if (next) walk(next);
      else if (!specifier.startsWith(".") && !specifier.startsWith("@/")) packages.add(specifier);
    }
  };
  walk(entry);
  return { files: [...seen].map((file) => relative(root, file)), packages: [...packages] };
}

describe("the holiday library stays on the server", () => {
  const clients = ["app", "components", "lib"].flatMap((directory) => sources(join(root, directory))).filter((file) => directive(readFileSync(file, "utf8"), "use client"));

  it("finds the client files it checks", () => {
    expect(clients.length).toBeGreaterThan(50);
  });

  it("is not reachable from any client component", () => {
    const leaks = clients.flatMap((client) => {
      const { files, packages } = reachable(client);
      return [...files.filter((file) => FORBIDDEN.has(file)), ...packages.filter((name) => name === "date-holidays")].map((hit) => `${relative(root, client)} -> ${hit}`);
    });
    expect(leaks).toEqual([]);
  });

  it("does reach the library from the server side, so the check can fail", () => {
    const { files, packages } = reachable(join(root, "lib/performance.ts"));
    expect(files).toContain("lib/calendar-fill.ts");
    expect(files).toContain("lib/ph-holidays.ts");
    expect(packages).toContain("date-holidays");
  });

  it("stops at a server action file, as the browser only gets a stub for it", () => {
    const { files } = reachable(join(root, "components/performance/non-working-date-dialog.tsx"));
    expect(files).toContain("app/(hrms)/performance/actions.ts");
    expect(files).not.toContain("lib/performance.ts");
  });
});
