import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RETENTION_DEFAULT_YEARS, retentionConfig, retentionCutoff } from "@/lib/retention/config";
import { RETENTION_PLACEHOLDER, placeholderColumns, runAllRetention, runRetention, type DueRecord, type RetentionContext, type RetentionRule } from "@/lib/retention/routine";

let db: PGlite;
let deleted: string[];
let held: Set<string>;
let failing: Set<string>;
const NOW = new Date("2026-12-07T02:00:00Z");

const rule: RetentionRule = {
  dataType: "applications", table: "people", key: "id", ...placeholderColumns(["name", "email"]), holdKind: "applicant",
  async findDue(database, cutoff) {
    const { rows } = await database.query<{ id: string; file: string | null }>(`SELECT id::text, file FROM people WHERE anchor <= $1 AND name <> '${RETENTION_PLACEHOLDER}' ORDER BY id`, [cutoff.toISOString().slice(0, 10)]);
    return rows.map((row): DueRecord => ({ id: row.id, fileIds: row.file ? row.file.split(",") : [] }));
  },
};
const context = (over: Partial<RetentionContext> = {}): RetentionContext => ({
  db, config: retentionConfig({}), now: () => NOW,
  deleteFile: async (id) => { if (failing.has(id)) return false; deleted.push(id); return true; },
  isHeld: async (_kind, id) => held.has(id), ...over,
});
const people = async () => (await db.query<{ id: number; name: string; email: string; city: string }>(`SELECT id, name, email, city FROM people ORDER BY id`)).rows;

beforeEach(async () => {
  deleted = []; held = new Set(); failing = new Set();
  db = new PGlite();
  await db.exec(`CREATE TABLE people (id int PRIMARY KEY, name text, email text, city text, file text, anchor date);
    INSERT INTO people VALUES (1,'Ana','ana@x.test','Cainta','f1,f2','2025-01-01'), (2,'Ben','ben@x.test','Pasig',NULL,'2025-06-01'),
      (3,'Cy','cy@x.test','Rizal','f3','2026-06-01'), (4,'Di','di@x.test','Taytay','f4','2024-01-01')`);
});
afterEach(async () => { await db.close(); });

it("has the five default periods and lets the environment change them", () => {
  expect(RETENTION_DEFAULT_YEARS).toEqual({ applications: 1, careers_accounts: 2, employees: 5, portal_users: 1, audit_events: 2 });
  expect(retentionConfig({}).years).toEqual(RETENTION_DEFAULT_YEARS);
  expect(retentionConfig({ RETENTION_EMPLOYEES_YEARS: "7", RETENTION_APPLICATIONS_YEARS: "0", RETENTION_AUDIT_EVENTS_YEARS: "x" }).years).toMatchObject({ employees: 7, applications: 1, audit_events: 2 });
  expect(retentionCutoff(retentionConfig({}), "employees", NOW).toISOString().slice(0, 10)).toBe("2021-12-07");
});

it("report-only is off unless asked for", () => {
  expect(retentionConfig({}).reportOnly).toBe(false);
  expect(retentionConfig({ NODE_ENV: "production" }).reportOnly).toBe(false);
  expect(retentionConfig({ RETENTION_REPORT_ONLY: "true" }).reportOnly).toBe(true);
});

it("anonymizes the personal fields to the placeholder, keeps the rest, deletes the files and returns counts", async () => {
  const counts = await runRetention(rule, context());
  expect(counts).toEqual({ due: 3, held: 0, anonymized: 3, filesDeleted: 2 + 1, failed: 0 });
  expect(deleted.sort()).toEqual(["f1", "f2", "f4"]);
  expect(await people()).toEqual([
    { id: 1, name: RETENTION_PLACEHOLDER, email: RETENTION_PLACEHOLDER, city: "Cainta" }, { id: 2, name: RETENTION_PLACEHOLDER, email: RETENTION_PLACEHOLDER, city: "Pasig" },
    { id: 3, name: "Cy", email: "cy@x.test", city: "Rizal" }, { id: 4, name: RETENTION_PLACEHOLDER, email: RETENTION_PLACEHOLDER, city: "Taytay" },
  ]);
});

it("is idempotent: a second run finds nothing and changes nothing", async () => {
  await runRetention(rule, context());
  deleted = [];
  expect(await runRetention(rule, context())).toEqual({ due: 0, held: 0, anonymized: 0, filesDeleted: 0, failed: 0 });
  expect(deleted).toEqual([]);
});

it("skips a held record and leaves it whole", async () => {
  held.add("1");
  expect(await runRetention(rule, context())).toMatchObject({ due: 3, held: 1, anonymized: 2 });
  expect((await people())[0]).toMatchObject({ name: "Ana", email: "ana@x.test" });
  expect(deleted).not.toContain("f1");
});

it("leaves a record with an undeleted file for the next run, then finishes it", async () => {
  failing.add("f2");
  expect(await runRetention(rule, context())).toMatchObject({ due: 3, anonymized: 2, failed: 1 });
  expect((await people())[0].name).toBe("Ana");
  failing.clear();
  expect(await runRetention(rule, context())).toMatchObject({ due: 1, anonymized: 1, failed: 0 });
  expect((await people())[0].name).toBe(RETENTION_PLACEHOLDER);
});

it("continues past a failure on one record", async () => {
  const boom = vi.fn(async (id: string) => { if (id === "f1") throw new Error("network"); deleted.push(id); return true; });
  expect(await runRetention(rule, context({ deleteFile: boom }))).toMatchObject({ due: 3, anonymized: 2, failed: 1 });
  expect((await people()).map((p) => p.name)).toEqual(["Ana", RETENTION_PLACEHOLDER, "Cy", RETENTION_PLACEHOLDER]);
});

it("report-only returns the same counts and changes nothing", async () => {
  const live = await runRetention(rule, context({ config: { ...retentionConfig({}), reportOnly: true } }));
  expect(live).toEqual({ due: 3, held: 0, anonymized: 3, filesDeleted: 3, failed: 0 });
  expect(deleted).toEqual([]);
  expect((await people()).every((p) => p.name !== RETENTION_PLACEHOLDER)).toBe(true);
  held.add("2");
  expect(await runRetention(rule, context({ config: { ...retentionConfig({}), reportOnly: true } }))).toMatchObject({ due: 3, held: 1, anonymized: 2 });
});

it("uses the injected clock: a later date makes more records due", async () => {
  const later = await runRetention(rule, context({ now: () => new Date("2027-12-07T00:00:00Z") }));
  expect(later.due).toBe(4);
});

it("rejects an unsafe table or column name in a rule", async () => {
  const bad = { ...rule, ...(() => { try { return placeholderColumns(["name; DROP TABLE people"]); } catch { return { set: "name = (SELECT 1/0)", pending: "true" }; } })() };
  expect(await runRetention(bad, context())).toMatchObject({ anonymized: 0, failed: 3 });
  expect(await people()).toHaveLength(4);
});

it("runs every rule and returns counts per data type", async () => {
  expect(await runAllRetention([rule], context())).toEqual({ applications: { due: 3, held: 0, anonymized: 3, filesDeleted: 3, failed: 0 } });
  const { RETENTION_RULES } = await import("@/lib/retention/rules");
  expect(RETENTION_RULES.map((rule) => rule.dataType)).toEqual(["applications", "applications", "employees"]);
});

it("cleans related data before marking the record, and leaves the record for the next run when that fails", async () => {
  let fail = true;
  const withRelated: RetentionRule = { ...rule, async related(database, id) { if (fail && id === "1") throw new Error("boom"); await database.query(`UPDATE people SET city = 'cleared' WHERE id = $1`, [id]); } };
  expect(await runRetention(withRelated, context())).toMatchObject({ anonymized: 2, failed: 1 });
  expect((await people())[0]).toMatchObject({ name: "Ana", city: "Cainta" });
  fail = false;
  expect(await runRetention(withRelated, context())).toMatchObject({ anonymized: 1, failed: 0 });
  expect((await people())[0]).toMatchObject({ name: RETENTION_PLACEHOLDER, city: "cleared" });
});

it("adds up the counts of rules that share a data type", async () => {
  expect(await runAllRetention([rule, { ...rule, findDue: async () => [] }], context())).toEqual({ applications: { due: 3, held: 0, anonymized: 3, filesDeleted: 3, failed: 0 } });
});
