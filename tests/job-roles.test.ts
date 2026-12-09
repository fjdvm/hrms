import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildRoleList, checkRole, isExcludedRole } from "@/lib/job-roles";
import { jobRolesFor } from "@/lib/job-roles-store";
import { FAKE_PORTAL_URL, FAKE_SECRET, FAKE_SYSTEM, FakePortal, portalFetch } from "./fake-portal";

const SEEDED = ["Cashier", "CREOMS Manager", "General Manager", "Head Cook", "HRMS Manager", "IMS Manager", "POS Manager", "QA Officer", "Staff/Employee"];

describe("excluded roles", () => {
  it.each(["Admin", "  admin ", "Administrator", "CEO", "ceo", "Chief Executive CEO", "VP", "VP of Sales", "Sales VP", "Vice President", "vice-president, Operations"])(
    "%s is excluded", (title) => expect(isExcludedRole(title)).toBe(true));
  it.each(["Cashier", "Administrative Assistant", "Admin Assistant Trainee".replace("Admin Assistant Trainee", "Office Admin Clerk"), "Developer", "Supervisor"])(
    "%s is allowed", (title) => expect(isExcludedRole(title)).toBe(false));
});

describe("checkRole", () => {
  it("cleans spaces and keeps the spelling", () => expect(checkRole("  Production   Supervisor ")).toEqual({ ok: true, role: "Production Supervisor" }));
  it("accepts the marks titles use", () => expect(checkRole("Sales & Marketing (Cainta) / Night-shift, Jr. +")).toMatchObject({ ok: true }));
  it("refuses an empty role", () => expect(checkRole("   ")).toEqual({ ok: false, error: "Enter a role." }));
  it("refuses other characters", () => expect(checkRole("Cook <b>")).toMatchObject({ ok: false, error: expect.stringContaining("can only contain letters") }));
  it("refuses a role that is too long", () => expect(checkRole("a".repeat(121))).toMatchObject({ ok: false, error: expect.stringContaining("too long") }));
  it.each(["Admin", "CEO", "VP Finance", "Vice President of Sales"])("refuses %s", (role) =>
    expect(checkRole(role)).toEqual({ ok: false, error: "That role can't be used for a Job Posting." }));
});

describe("buildRoleList", () => {
  it("merges duplicates ignoring case and extra spaces, keeping the first spelling", () =>
    expect(buildRoleList(["Cashier", "cashier", "  CASHIER "], ["Head  Cook", "head cook"])).toEqual(["Cashier", "Head Cook"]));
  it("leaves out the excluded roles, including inside existing titles", () =>
    expect(buildRoleList(["Admin", "CEO", "VP Operations", "Cashier"])).toEqual(["Cashier"]));
  it("sorts without regard to case and drops blanks", () => expect(buildRoleList(["cook", "Baker", "", "  ", "Assistant"])).toEqual(["Assistant", "Baker", "cook"]));
});

describe("jobRolesFor", () => {
  let db: PGlite;
  let portal: FakePortal;
  const ada = { name: "Ada Okafor", username: "ada", email: "ada@example.test", role: "HR Officer" };

  beforeEach(async () => {
    db = new PGlite();
    await db.exec(`CREATE TABLE public.job_postings (title text, status text DEFAULT 'open'); CREATE TABLE public.job_templates (title text);`);
    await db.exec(await readFile(new URL("../migrations/0072-job-roles.sql", import.meta.url), "utf8"));
    portal = new FakePortal();
    vi.stubGlobal("fetch", portalFetch(portal));
    vi.stubEnv("PORTAL_URL", FAKE_PORTAL_URL);
    vi.stubEnv("PORTAL_SYSTEM_NAME", FAKE_SYSTEM);
    vi.stubEnv("PORTAL_SYSTEM_SECRET", FAKE_SECRET);
    vi.stubEnv("HRMS_DEV_BYPASS", "");
  });
  afterEach(async () => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); await db.close(); });

  const roles = (modules = ["Job Postings"]) => jobRolesFor(portal.signIn(ada, modules), db);

  it("lists the seeded roles, sorted, with none of the excluded ones", async () => {
    expect(await roles().list()).toEqual(SEEDED);
  });

  it("adds only the titles of published postings, merged and without excluded roles", async () => {
    await db.exec(`INSERT INTO public.job_postings VALUES ('cashier', 'open'), ('Barista', 'open'), ('CEO', 'open'), ('VP Sales', 'open'),
      ('sfdsf', 'draft'), ('Old Role', 'closed'), ('Filled Role', 'filled');
      INSERT INTO public.job_templates VALUES ('  Barista '), ('Admin'), ('Baker'), ('');`);
    const list = await roles().list();
    expect(list).toEqual([...SEEDED, "Barista"].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" })));
    for (const gone of ["CEO", "sfdsf", "Old Role", "Filled Role", "Baker"]) expect(list).not.toContain(gone);
    expect(list.filter((role) => role.toLowerCase() === "cashier")).toEqual(["Cashier"]);
  });

  it("saves a valid new role and returns it as typed (cleaned), but lists it only once a posting is published", async () => {
    const store = roles();
    expect(await store.add("  Production   Supervisor ")).toEqual({ ok: true, role: "Production Supervisor" });
    expect(await store.list()).not.toContain("Production Supervisor");
    await db.exec(`INSERT INTO public.job_postings VALUES ('Production Supervisor', 'open')`);
    expect(await store.list()).toContain("Production Supervisor");
  });

  it("returns the role already saved when it is added again in another case", async () => {
    const store = roles();
    await store.add("Production Supervisor");
    expect(await store.add("production  supervisor")).toEqual({ ok: true, role: "Production Supervisor" });
    const { rows } = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.job_roles WHERE key = 'production supervisor'`);
    expect(rows[0].n).toBe(1);
  });

  it("returns a seeded role's own spelling when it is added again", async () => {
    expect(await roles().add("cashier")).toEqual({ ok: true, role: "Cashier" });
  });

  it.each(["Admin", "CEO", "VP Finance", "", "Cook <b>"])("refuses %j and saves nothing", async (role) => {
    expect(await roles().add(role)).toMatchObject({ ok: false });
    const { rows } = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.job_roles`);
    expect(rows[0].n).toBe(SEEDED.length);
  });

  it("offers nothing and saves nothing without the Job Postings Module", async () => {
    const store = roles(["Applications"]);
    expect(await store.list()).toEqual([]);
    expect(await store.add("Barista")).toMatchObject({ ok: false });
    const { rows } = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.job_roles WHERE key = 'barista'`);
    expect(rows[0].n).toBe(0);
  });
});
