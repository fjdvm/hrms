import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BUDGET_WARNING_PERCENT, readAiBudgetUse } from "@/lib/ai/budget-use";
import { needsAttentionRows } from "@/lib/dashboard";
import { needsAttentionSummary } from "@/lib/dashboard-data";

let db: PGlite;
const NOON = new Date("2026-12-07T04:00:00Z"); // 7 Dec 2026, noon in Manila
/** Writes `n` counted calls on the Manila day of `at` (and `refused` ones that count for nothing). */
async function use(n: number, at: Date = NOON, counted = true) {
  for (let i = 0; i < n; i += 1) {
    await db.query(
      `INSERT INTO hrms_ai_usage (applicant_id, feature, model, outcome, error_code, error_reason, counts_toward_limit, created_at) VALUES ($1, 'resume-prefill', 'm', $2, $3, $4, $5, $6)`,
      [`app-${i}`, counted ? "success" : "refused", counted ? null : "AI-0089", counted ? null : "limit-reached", counted, at.toISOString()],
    );
  }
}
const lines = async (budget: string | undefined, pages = ["/applicants"], at = NOON) => {
  if (budget === undefined) vi.stubEnv("AI_DAILY_BUDGET", ""); else vi.stubEnv("AI_DAILY_BUDGET", budget);
  const summary = await needsAttentionSummary(at, db);
  const view = needsAttentionRows({ needsAttention: summary } as never, at, pages)!;
  return { summary, rows: view.rows.filter((row) => row.id.startsWith("ai-budget")), headline: view.headline };
};

beforeEach(async () => {
  db = new PGlite();
  for (const fixture of ["careers-job-postings.sql", "careers-applications.sql"]) await db.exec(await readFile(new URL(`./fixtures/${fixture}`, import.meta.url), "utf8"));
  await db.exec(`CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text NOT NULL, email text NOT NULL UNIQUE)`);
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter((n) => n.endsWith(".sql")).sort()) await db.exec(await readFile(new URL(name, directory), "utf8"));
  await db.exec(`CREATE SCHEMA neon_auth; CREATE TABLE neon_auth."user" (id text PRIMARY KEY);`);
});
afterEach(async () => { await db.close(); vi.unstubAllEnvs(); });

describe("the AI budget notice", () => {
  it("warns at 80% and not before", async () => {
    expect(BUDGET_WARNING_PERCENT).toBe(80);
    await use(159);
    expect(await readAiBudgetUse(db, 200, NOON)).toBeNull();
    expect((await lines("200")).rows).toEqual([]);
    await use(1);
    expect(await readAiBudgetUse(db, 200, NOON)).toEqual({ used: 160, budget: 200, level: "warning" });
    expect((await lines("200")).rows).toEqual([expect.objectContaining({ id: "ai-budget-warning", title: "AI budget nearly used", detail: "160 of 200 AI calls used today", href: "/applicants", muted: false })]);
  });

  it("says prefill is paused and resumes tomorrow once the budget is used up, and the warning goes", async () => {
    await use(199);
    expect((await lines("200")).rows.map((row) => row.id)).toEqual(["ai-budget-warning"]);
    await use(1);
    const { rows } = await lines("200");
    expect(rows).toEqual([expect.objectContaining({ id: "ai-budget-paused", title: "AI budget used up", detail: "200 of 200 used. Prefill paused until tomorrow" })]);
    await use(5); // whatever slipped past is still shown accurately
    expect((await readAiBudgetUse(db, 200, NOON))).toMatchObject({ used: 205, level: "paused" });
  });

  it("counts only calls that count: refused and provider-failed calls do not use the budget", async () => {
    await use(500, NOON, false);
    expect(await readAiBudgetUse(db, 200, NOON)).toBeNull();
  });

  it("respects the Manila day: 11 pm Manila is still today, midnight Manila starts a clean day", async () => {
    await use(160, new Date("2026-12-07T15:30:00Z")); // 11:30 pm on 7 Dec, Manila
    expect(await readAiBudgetUse(db, 200, new Date("2026-12-07T15:59:00Z"))).toMatchObject({ used: 160 });
    expect(await readAiBudgetUse(db, 200, new Date("2026-12-07T16:00:00Z"))).toBeNull(); // 12:00 am on 8 Dec, Manila
    expect(await readAiBudgetUse(db, 200, new Date("2026-12-06T15:59:00Z"))).toBeNull(); // the day before
  });

  it("shows nothing when no AI_DAILY_BUDGET is set", async () => {
    await use(300);
    const unset = await lines(undefined);
    expect(unset.rows).toEqual([]);
    expect(unset.summary.aiBudget).toBeUndefined();
    expect(await readAiBudgetUse(db, null, NOON)).toBeNull();
  });

  it("is shown only to Staff who may open Applications, and adds one thing to do", async () => {
    await use(200);
    expect((await lines("200", ["/offers"])).rows).toEqual([]);
    const shown = await lines("200", ["/applicants"]);
    expect(shown.rows).toHaveLength(1);
    expect(shown.headline).toBe("1 thing to do today");
  });

  it("reads the figure when the Dashboard opens: a later call changes it only the next time it is read", async () => {
    await use(159);
    expect((await lines("200")).rows).toEqual([]);
    await use(1);
    expect((await lines("200")).rows).toHaveLength(1);
  });
});
