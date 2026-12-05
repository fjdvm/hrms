// Seeds or removes the demo-defense data (per hundred people: 30 applicants, 50 hired Employees, 20 onboarding, plus Performance, ube-production Trainings and POS sales).
// Usage: HRMS_ALLOW_DEMO_SEED=true DIRECT_URL=... node scripts/demo-defense.mjs <status|seed|seed-more|seed-trainings|seed-sales|remove> [--batch=N] [--include-submitted] [--host=<db host>]
// See docs/agents/demo-defense-data.md.
import { readFile } from "node:fs/promises";
import pg from "pg";

const mode = process.argv[2];
const includeSubmitted = process.argv.includes("--include-submitted");
const batchArg = process.argv.find((arg) => arg.startsWith("--batch="))?.slice(8);
const confirmedHost = process.argv.find((arg) => arg.startsWith("--host="))?.slice(7);

if (!["status", "seed", "seed-more", "seed-trainings", "seed-sales", "remove"].includes(mode)) throw new Error("Usage: demo-defense.mjs <status|seed|seed-more|seed-trainings|seed-sales|remove> [--batch=N] [--include-submitted] [--host=<db host>]");
if (!process.env.DIRECT_URL) throw new Error("DIRECT_URL is required");
if (mode !== "status" && process.env.HRMS_ALLOW_DEMO_SEED !== "true") throw new Error("Set HRMS_ALLOW_DEMO_SEED=true to change data");
const url = new URL(process.env.DIRECT_URL);
if (url.hostname.includes("-pooler")) throw new Error("DIRECT_URL must be a non-pooled connection");
const local = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
console.log(`Database host: ${url.hostname}`);
if (mode !== "status" && !local && confirmedHost !== url.hostname) {
  throw new Error(`This is not a local database. Re-run with --host=${url.hostname} to confirm you mean it.`);
}

const client = new pg.Client({ connectionString: process.env.DIRECT_URL });
await client.connect();
try {
  const counts = async () => (await client.query(`
    SELECT
      (SELECT count(*) FROM public.hrms_manual_applications WHERE added_by_name = 'Demo seed (defense)' AND email LIKE 'demo-defense-%@example.test')::int AS applications,
      (SELECT count(*) FROM public.hrms_employees WHERE hired_by_name = 'Demo seed (defense)' AND email LIKE 'demo-defense-%@example.test')::int AS employees,
      (SELECT count(*) FROM public.hrms_employees WHERE hired_by_name = 'Demo seed (defense)' AND status = 'Onboarding')::int AS onboarding,
      (SELECT count(*) FROM public.hrms_evaluations e JOIN public.hrms_employees x ON x.id = e.employee_id WHERE x.hired_by_name = 'Demo seed (defense)')::int AS evaluations`)).rows[0];
  console.log("Before:", await counts());
  if (mode !== "status") {
    // seed-more is seed.sql for the next hundred people (101-200 by default): the same mix, new people, nothing shared with the first batch.
    const batch = mode === "seed-more" ? Number(batchArg ?? 1) : 0;
    if (!Number.isInteger(batch) || batch < 0 || batch > 9 || (mode === "seed-more" && batch < 1)) throw new Error("--batch must be a whole number from 1 to 9");
    const file = mode === "seed-more" ? "seed" : mode;
    const sql = await readFile(new URL(`./demo-defense/${file}.sql`, import.meta.url), "utf8");
    await client.query("BEGIN");
    try {
      if (includeSubmitted) await client.query("SET LOCAL demo.allow_submitted = 'on'");
      if (batch > 0) await client.query(`SET LOCAL demo.batch = '${batch}'`);
      await client.query(sql);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
    console.log("After: ", await counts());
  }
} finally {
  await client.end();
}
