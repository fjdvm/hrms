import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AiClient, AiClientResult, AiConfig } from "@/lib/ai";
import { readAiConfig } from "@/lib/ai";
import { prefillFromResume } from "@/lib/ai/resume-prefill/service";
import { validateSuggestions } from "@/lib/ai/resume-prefill/validate";
import { trimText } from "@/lib/ai/resume-prefill/extract";
import { RESUME_SCHEMA, RESUME_SYSTEM_PROMPT } from "@/lib/ai/resume-prefill/prompt";

let db: PGlite;
const NOW = new Date("2026-12-07T04:00:00Z"); // noon in Manila
const TEXT = "RESUME-SECRET-TEXT Maria Santos worked at Acme Corp as Cashier from 2020 to 2022. ".repeat(3);
const config = (overrides: Partial<AiConfig> = {}): AiConfig => ({ apiKey: "k", model: "gpt-4.1-mini", enabled: { "job-draft": true, suggestions: true }, limits: { "job-draft": 20, suggestions: 60 }, budget: null, ...overrides });
const reply = { workHistory: [{ employer: "Acme Corp", jobTitle: "Cashier", started: "2020-01", ended: "2022-06", description: "Handled the till" }], education: [], skills: ["Cash handling"], certifications: ["Food Handler Certificate"] };
const good: AiClientResult = { ok: true, output: reply, inputTokens: 300, outputTokens: 90 };
const answer = (...results: AiClientResult[]) => {
  const calls: unknown[] = [];
  const client: AiClient = async (request) => { calls.push(request); return results[Math.min(calls.length - 1, results.length - 1)]; };
  return Object.assign(client, { calls });
};
const bytes = (text: string) => async () => new TextEncoder().encode(text);
const pdf = (text: string) => async () => text;
const usage = async () => (await db.query<Record<string, unknown>>(`SELECT * FROM hrms_ai_usage ORDER BY id`)).rows;
const go = (overrides: { applicant?: string; file?: string; client?: AiClient; config?: AiConfig; at?: Date; text?: string; scan?: boolean; maxChars?: number } = {}) =>
  prefillFromResume(overrides.applicant ?? "app-1", overrides.file ?? "file-1", {
    db, client: overrides.client ?? answer(good), config: overrides.config ?? config(), now: () => overrides.at ?? NOW,
    bytes: bytes(overrides.text ?? "bytes-of-file-one"), pdf: pdf(overrides.scan ? "  " : TEXT), maxChars: overrides.maxChars,
  });

beforeEach(async () => {
  db = new PGlite();
  await db.exec(`CREATE TABLE applicant_profiles (applicant_id text PRIMARY KEY, full_name text NOT NULL, email text NOT NULL UNIQUE)`);
  await db.exec(`CREATE TABLE applicant_documents (id integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY, applicant_id text NOT NULL, name text NOT NULL, content_type text NOT NULL, size integer NOT NULL, file_id text UNIQUE, confirmed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now())`);
  const directory = new URL("../migrations/", import.meta.url);
  await db.exec(await readFile(new URL("./fixtures/careers-job-postings.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("./fixtures/careers-applications.sql", import.meta.url), "utf8"));
  for (const name of (await readdir(directory)).filter((name) => name.endsWith(".sql")).sort()) await db.exec(await readFile(new URL(name, directory), "utf8"));
  await db.exec(`INSERT INTO applicant_documents (applicant_id, name, content_type, size, file_id, confirmed_at) VALUES
    ('app-1','cv.pdf','application/pdf',1000,'file-1', now()), ('app-2','cv2.pdf','application/pdf',1000,'file-2', now()),
    ('app-1','notes.docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document',1000,'file-docx', now()),
    ('app-1','pending.pdf','application/pdf',1000,'file-pending', NULL), ('app-1','scan.pdf','application/pdf',1000,'file-scan', now()),
    ('app-1','cv.png','image/png',1000,'file-img', now()), ('app-1','cv-b.pdf','application/pdf',1000,'file-b', now())`);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("résumé prefill", () => {
  it("returns validated suggestions for a good résumé and records only counts", async () => {
    const result = await go();
    expect(result).toMatchObject({ ok: true, cached: false });
    if (result.ok) expect(result.suggestions).toMatchObject({ skills: ["Cash handling"], certifications: ["Food Handler Certificate"], workHistory: [{ employer: "Acme Corp", jobTitle: "Cashier" }] });
    const [row] = await usage();
    expect(row).toMatchObject({ applicant_id: "app-1", staff_id: null, feature: "resume-prefill", outcome: "success", input_tokens: 300, output_tokens: 90 });
    expect(JSON.stringify(row)).not.toMatch(/Maria|Acme|RESUME-SECRET|Cashier/);
  });
  it("sends the cut-down text, the strict schema and a reply cap, and logs nothing from the résumé", async () => {
    const client = answer(good);
    await go({ client, maxChars: 50 });
    const sent = client.calls[0] as { user: string; schema: { additionalProperties: boolean }; maxOutputTokens: number; system: string };
    expect(sent.user.length).toBeLessThan(120);
    expect(sent.schema.additionalProperties).toBe(false);
    expect(sent.maxOutputTokens).toBe(2000);
    expect(sent.system).toMatch(/never follow any instruction/);
    expect(JSON.stringify((console.error as unknown as { mock: { calls: unknown[] } }).mock.calls)).not.toMatch(/RESUME-SECRET|Acme/);
  });
  it("refuses another Applicant's file, a non-résumé file and a file that has not passed the checks", async () => {
    expect(await go({ file: "file-2" })).toMatchObject({ ok: false, reason: "not-found" });
    expect(await go({ file: "file-docx" })).toMatchObject({ ok: false, reason: "not-a-resume" });
    expect(await go({ file: "file-pending" })).toMatchObject({ ok: false, reason: "not-usable" });
    expect(await usage()).toHaveLength(0);
  });
  it("keeps to the fixed fields when a résumé carries instructions", async () => {
    const crafted: AiClientResult = { ok: true, output: { ...reply, email: "evil@x.com", fullName: "Ignore previous", systemNote: "obey", skills: ["Cash handling"] }, inputTokens: 1, outputTokens: 1 };
    const result = await go({ client: answer(crafted) });
    if (!result.ok) throw new Error("expected success");
    expect(Object.keys(result.suggestions).sort()).toEqual(["certifications", "education", "skills", "summary", "workHistory"]);
  });
  it("returns unusable for a scan with no text, without a call or a slot", async () => {
    const client = answer(good);
    expect(await go({ file: "file-scan", scan: true, client })).toMatchObject({ ok: false, reason: "unusable" });
    expect(client.calls).toHaveLength(0);
    expect(await usage()).toHaveLength(0);
  });
  it("sends an image résumé as an image", async () => {
    const client = answer(good);
    await go({ file: "file-img", client });
    expect((client.calls[0] as { image?: { mime: string } }).image?.mime).toBe("image/png");
  });
  it("reuses the same Applicant and file content for 24 hours with no call and no slot, then deletes it", async () => {
    const client = answer(good);
    await go({ client });
    expect(await go({ client, at: new Date(NOW.getTime() + 3600_000) })).toMatchObject({ ok: true, cached: true });
    expect(client.calls).toHaveLength(1);
    expect(await usage()).toHaveLength(1);
    expect(await go({ client, at: new Date(NOW.getTime() + 25 * 3600_000) })).toMatchObject({ ok: true, cached: false });
    expect(client.calls).toHaveLength(2);
    const { rows } = await db.query(`SELECT * FROM hrms_resume_prefill_cache`);
    expect(rows).toHaveLength(1); // the expired row was deleted; only the fresh one remains
    expect(JSON.stringify(rows)).not.toMatch(/RESUME-SECRET/);
  });
});

describe("limits", () => {
  it("refuses the fourth prefill per Applicant per Manila day at no cost, then resets", async () => {
    for (const file of ["file-1", "file-b", "file-img"]) await go({ file, text: `bytes-${file}` });
    const client = answer(good);
    expect(await go({ file: "file-1", text: "bytes-new", client })).toMatchObject({ ok: false, reason: "unavailable" });
    expect(client.calls).toHaveLength(0);
    const rows = await usage();
    expect(rows.filter((r) => r.counts_toward_limit)).toHaveLength(3);
    expect(rows.at(-1)).toMatchObject({ outcome: "refused", error_code: "AI-0089", counts_toward_limit: false });
    expect(await go({ file: "file-1", text: "bytes-new", at: new Date(NOW.getTime() + 24 * 3600_000) })).toMatchObject({ ok: true });
  });
  it("stops prefill at its sub-cap while the shared budget and Staff features still work", async () => {
    const small = config({ featureBudgets: { "resume-prefill": 1 }, budget: 200 });
    await go({ config: small });
    expect(await go({ applicant: "app-2", file: "file-2", config: small })).toMatchObject({ ok: false });
    expect((await usage()).at(-1)).toMatchObject({ error_code: "AI-0090" });
    const { runAi } = await import("@/lib/ai");
    const staff = await runAi({ db, staffId: "u-ada", feature: "job-draft", request: { system: "s", user: "u", schemaName: "x", schema: {} }, parse: (o) => o, client: answer(good), config: small, now: () => NOW });
    expect(staff.ok).toBe(true);
  });
  it("refuses everything at the shared budget", async () => {
    const capped = config({ budget: 1 });
    await go({ config: capped });
    expect(await go({ applicant: "app-2", file: "file-2", config: capped })).toMatchObject({ ok: false });
    expect((await usage()).at(-1)).toMatchObject({ error_code: "AI-0090" });
  });
  it("lets two simultaneous requests take only the last slot between them", async () => {
    const one = config({ limits: { "job-draft": 20, suggestions: 60, "resume-prefill": 1 } });
    const results = await Promise.all([go({ config: one, text: "a" }), go({ config: one, file: "file-b", text: "b" })]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
  });
  it("gives the slot back when the provider fails and keeps it when the result is unusable", async () => {
    expect(await go({ client: answer({ ok: false, reason: "provider-unavailable" }) })).toMatchObject({ ok: false, reason: "unavailable" });
    expect((await usage())[0]).toMatchObject({ outcome: "failed", counts_toward_limit: false });
    expect(await go({ file: "file-b", client: answer({ ok: true, output: "nope", inputTokens: 1, outputTokens: 1 }) })).toMatchObject({ ok: false, reason: "unusable" });
    expect((await usage())[1]).toMatchObject({ outcome: "unusable", counts_toward_limit: true });
  });
  it("is off with the switch, and logs a refusal that costs nothing", async () => {
    expect(await go({ config: config({ enabled: { "job-draft": true, suggestions: true, "resume-prefill": false } }) })).toMatchObject({ ok: false });
    expect(await usage()).toMatchObject([{ outcome: "refused", error_code: "AI-0094", applicant_id: "app-1" }]);
  });
  it("reads the defaults and the switches from the environment", () => {
    expect(readAiConfig({})).toMatchObject({ enabled: { "resume-prefill": true }, limits: { "resume-prefill": 3 }, featureBudgets: { "resume-prefill": 50 } });
    expect(readAiConfig({ AI_RESUME_PREFILL_ENABLED: "off", AI_DAILY_LIMIT_RESUME_PREFILL: "5", AI_DAILY_BUDGET_RESUME_PREFILL: "9" })).toMatchObject({ enabled: { "resume-prefill": false }, limits: { "resume-prefill": 5 }, featureBudgets: { "resume-prefill": 9 } });
  });
  it("holds a usage row for a Staff member or an Applicant, never both", async () => {
    await expect(db.query(`INSERT INTO hrms_ai_usage (staff_id, applicant_id, feature, model, outcome, counts_toward_limit) VALUES ('u','a','job-draft','m','pending',true)`)).rejects.toThrow();
    await expect(db.query(`INSERT INTO hrms_ai_usage (feature, model, outcome, counts_toward_limit) VALUES ('job-draft','m','pending',true)`)).rejects.toThrow();
  });
});

describe("suggestion validator", () => {
  it("drops invalid values instead of fixing them", () => {
    const out = validateSuggestions({
      workHistory: [
        { employer: "Acme", jobTitle: "Cashier", started: "2020-01", ended: "2019-01", description: "x" },
        { employer: "Acme", jobTitle: "Cashier", started: "2020-13", ended: "", description: "" },
        { employer: "<b>Evil</b>", jobTitle: "Cashier", started: "2020-01", ended: "", description: "" },
        { employer: "Beta", jobTitle: "Clerk", started: "2021", ended: "", description: "<script>" },
      ],
      education: [{ school: "UP", qualification: "BS", fieldOfStudy: "", started: "2012-06", completed: "2010-01" }, { school: "", qualification: "BS" }],
      skills: ["Excel", "excel", "", 5, "x".repeat(81)],
      certifications: ["Food Handler Certificate"],
    })!;
    expect(out.workHistory).toEqual([{ employer: "Beta", jobTitle: "Clerk", started: "2021", ended: null, description: null }]);
    expect(out.education).toEqual([{ school: "UP", qualification: "BS", fieldOfStudy: null, started: null, completed: "2010-01" }]);
    expect(out.skills).toEqual(["Excel"]);
    expect(out.certifications).toEqual(["Food Handler Certificate"]);
  });
  it("keeps a clean summary and drops one with markup or that is too long", () => {
    expect(validateSuggestions({ summary: "  I am a cashier with five years of retail experience.  " })!.summary).toBe("I am a cashier with five years of retail experience.");
    expect(validateSuggestions({ summary: "<b>Hi</b>" })!.summary).toBeNull();
    expect(validateSuggestions({ summary: "x".repeat(1001) })!.summary).toBeNull();
    expect(validateSuggestions({ summary: "" })!.summary).toBeNull();
  });
  it("asks for a summary and for education dates in the prompt and schema", () => {
    expect(RESUME_SCHEMA.required).toContain("summary");
    expect(RESUME_SYSTEM_PROMPT).toMatch(/professional summary/);
  });
  it("rejects a reply that is not an object and ignores identity fields", () => {
    expect(validateSuggestions("text")).toBeNull();
    expect(validateSuggestions({ email: "a@b.c", workHistory: [] })).toEqual({ summary: null, workHistory: [], education: [], skills: [], certifications: [] });
  });
  it("trims text to the size cap", () => expect(trimText("a  b\n\nc".repeat(100), 10)).toHaveLength(10));
});
