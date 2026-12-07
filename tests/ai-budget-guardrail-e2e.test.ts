import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runAi } from "@/lib/ai";
import { needsAttentionRows } from "@/lib/dashboard";
import { needsAttentionSummary } from "@/lib/dashboard-data";

let db: PGlite;
let providerCalls: number;
const state = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@/lib/database", () => ({ database: { query: (...args: unknown[]) => (state.db as { query: (...a: unknown[]) => unknown }).query(...args) } }));
import { POST } from "@/app/api/careers/resume-prefill/route";

const NOW = new Date();
const reply = { workHistory: [{ employer: "Acme", jobTitle: "Cashier", started: "2020-01", ended: "2022-06", description: null }], education: [], skills: ["Cash handling"], certifications: [] };

/** The whole path with fakes at the edges only: Careers' request into HRMS, file-storage's link and bytes, and the provider. */
function stubNetwork() {
  vi.stubGlobal("fetch", vi.fn(async (url: string | URL) => {
    const address = String(url);
    if (address.startsWith("https://gateway.test/files/")) return Response.json({ url: `https://files.test/${address.split("/").pop()}` });
    if (address.startsWith("https://files.test/")) return new Response(new TextEncoder().encode(`image-bytes-${address.split("/").pop()}`));
    if (address.startsWith("https://api.openai.com/")) {
      providerCalls += 1;
      return Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify(reply) } }], usage: { prompt_tokens: 100, completion_tokens: 40 } });
    }
    throw new Error(`unexpected request ${address}`);
  }));
}
const careers = async (applicantId: string, fileId: string) => {
  const response = await POST(new Request("https://hrms.test/api/careers/resume-prefill", { method: "POST", headers: { authorization: "Bearer caller-key", "content-type": "application/json" }, body: JSON.stringify({ applicantId, fileId }) }));
  return { status: response.status, body: (await response.json()) as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
};
const addFile = (applicantId: string, fileId: string) =>
  db.query(`INSERT INTO applicant_documents (applicant_id, name, content_type, size, file_id, confirmed_at) VALUES ($1, 'cv.png', 'image/png', 1000, $2, now())`, [applicantId, fileId]);
const draftAsStaff = (staffId: string) => runAi({
  db: db as never, staffId, feature: "job-draft", request: { system: "s", user: "u", schemaName: "x", schema: {} }, parse: (output) => output,
  client: async () => ({ ok: true, output: { ok: true }, inputTokens: 1, outputTokens: 1 }),
});
const attention = async (pages = ["/applicants"]) => {
  const summary = await needsAttentionSummary(NOW, db as never);
  return needsAttentionRows({ needsAttention: summary } as never, NOW, pages)!.rows.filter((row) => row.id.startsWith("ai-budget")).map((row) => row.id);
};

beforeEach(async () => {
  providerCalls = 0;
  db = new PGlite();
  state.db = db;
  await db.exec(`CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text NOT NULL, email text NOT NULL UNIQUE)`);
  await db.exec(`CREATE TABLE applicant_documents (id integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY, applicant_id text NOT NULL, name text NOT NULL, content_type text NOT NULL, size integer NOT NULL, file_id text UNIQUE, confirmed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now())`);
  for (const fixture of ["careers-job-postings.sql", "careers-applications.sql"]) await db.exec(await readFile(new URL(`./fixtures/${fixture}`, import.meta.url), "utf8"));
  const directory = new URL("../migrations/", import.meta.url);
  for (const name of (await readdir(directory)).filter((n) => n.endsWith(".sql")).sort()) await db.exec(await readFile(new URL(name, directory), "utf8"));
  await db.exec(`CREATE SCHEMA IF NOT EXISTS neon_auth; CREATE TABLE IF NOT EXISTS neon_auth."user" (id text PRIMARY KEY);`);
  for (const [applicant, file] of [["app-1", "f1"], ["app-1", "f2"], ["app-1", "f3"], ["app-1", "f4"], ["app-2", "g1"], ["app-3", "h1"]]) await addFile(applicant, file);
  vi.stubEnv("CAREERS_CALLER_KEY", "caller-key");
  vi.stubEnv("API_GATEWAY_URL", "https://gateway.test");
  vi.stubEnv("API_GATEWAY_CALLER_KEY", "gateway-key");
  vi.stubEnv("OPENAI_API_KEY", "sk-test");
  vi.stubEnv("AI_DAILY_BUDGET", "");
  vi.stubEnv("AI_DAILY_BUDGET_RESUME_PREFILL", "");
  vi.stubEnv("AI_RESUME_PREFILL_ENABLED", "");
  stubNetwork();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(async () => { await db.close(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("the AI guardrail, end to end from the Careers request", () => {
  it("refuses an Applicant's fourth prefill of the day with the quiet answer and no provider call", async () => {
    for (const file of ["f1", "f2", "f3"]) expect((await careers("app-1", file)).status).toBe(200);
    expect(providerCalls).toBe(3);
    const fourth = await careers("app-1", "f4");
    expect(fourth.status).toBe(503);
    expect(fourth.body).toMatchObject({ error: "unavailable", message: expect.stringMatching(/fill in your profile yourself/) });
    expect(providerCalls).toBe(3);
  });

  it("answers a re-upload of the same file from the cache: no slot and no provider call", async () => {
    await addFile("app-1", "f1-again");
    vi.stubGlobal("fetch", vi.fn(async (url: string | URL) => {
      const address = String(url);
      if (address.startsWith("https://gateway.test/files/")) return Response.json({ url: "https://files.test/same" });
      if (address === "https://files.test/same") return new Response(new TextEncoder().encode("the very same bytes"));
      providerCalls += 1;
      return Response.json({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify(reply) } }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
    }));
    expect((await careers("app-1", "f1")).status).toBe(200);
    expect((await careers("app-1", "f1-again")).status).toBe(200);
    expect(providerCalls).toBe(1);
    expect((await db.query(`SELECT 1 FROM hrms_ai_usage WHERE counts_toward_limit`)).rows).toHaveLength(1);
  });

  it("stops prefill at its own sub-cap while the Job description drafter keeps working", async () => {
    vi.stubEnv("AI_DAILY_BUDGET", "100");
    vi.stubEnv("AI_DAILY_BUDGET_RESUME_PREFILL", "2");
    expect((await careers("app-1", "f1")).status).toBe(200);
    expect((await careers("app-2", "g1")).status).toBe(200);
    expect((await careers("app-3", "h1")).status).toBe(503);
    expect(providerCalls).toBe(2);
    expect(await draftAsStaff("u-ada")).toMatchObject({ ok: true });
  });

  it("stops every AI feature at the shared budget, and Needs attention says so at 80% and at 100%", async () => {
    vi.stubEnv("AI_DAILY_BUDGET", "5");
    expect(await attention()).toEqual([]);
    for (const [applicant, file] of [["app-1", "f1"], ["app-1", "f2"], ["app-2", "g1"]]) expect((await careers(applicant, file)).status).toBe(200);
    expect(await attention()).toEqual([]); // 3 of 5 is 60%
    expect((await careers("app-3", "h1")).status).toBe(200);
    expect(await attention()).toEqual(["ai-budget-warning"]); // 4 of 5 is 80%
    expect((await careers("app-1", "f3")).status).toBe(200);
    expect(await attention()).toEqual(["ai-budget-paused"]);
    expect((await careers("app-1", "f4")).status).toBe(503);
    expect(await draftAsStaff("u-ada")).toMatchObject({ ok: false });
    expect(providerCalls).toBe(5);
  });

  it("with the switch off takes no slot, makes no provider call, and gives the quiet answer", async () => {
    vi.stubEnv("AI_RESUME_PREFILL_ENABLED", "off");
    const answer = await careers("app-1", "f1");
    expect(answer.status).toBe(503);
    expect(answer.body.message).toMatch(/fill in your profile yourself/);
    expect(providerCalls).toBe(0);
    expect((await db.query(`SELECT 1 FROM hrms_ai_usage WHERE counts_toward_limit`)).rows).toHaveLength(0);
  });

  it("refuses a caller without the Careers key, and logs nothing from the résumé or the reply", async () => {
    const denied = await POST(new Request("https://hrms.test/api/careers/resume-prefill", { method: "POST", headers: { authorization: "Bearer wrong" }, body: JSON.stringify({ applicantId: "app-1", fileId: "f1" }) }));
    expect(denied.status).toBe(401);
    await careers("app-1", "f1");
    const stored = JSON.stringify((await db.query(`SELECT * FROM hrms_ai_usage`)).rows);
    for (const content of ["Acme", "Cashier", "Cash handling", "image-bytes"]) expect(stored).not.toContain(content);
  });
});
