import { pathToFileURL } from "node:url";
import nextEnv from "@next/env";
import pg from "pg";
import { fillCalendarYear } from "../lib/calendar-fill.ts";

/**
 * Fills the Company calendar with the Philippine holidays of the current year and the next, once each. Run after `npm run db:migrate`:
 * `npm run db:seed-calendar`. A year that is already filled is left exactly as HR has it, so running this again changes nothing. The same step
 * runs when a person first opens the Company calendar in a year that has not been filled.
 */
export const SYSTEM = { id: "system", name: "HRMS" };

export const manilaYear = (now = new Date()) => Number(now.toLocaleDateString("en-CA", { timeZone: "Asia/Manila" }).slice(0, 4));

/** The current and the next year, in Manila time. `db` is a pg client or pool; the caller owns the transaction. */
export async function seedCalendar(db, now = new Date()) {
  const year = manilaYear(now);
  const results = [];
  for (const each of [year, year + 1]) results.push(await fillCalendarYear(db, each, SYSTEM));
  return results;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  nextEnv.loadEnvConfig(process.cwd());
  if (!process.env.DIRECT_URL) throw new Error("DIRECT_URL is required");
  const client = new pg.Client({ connectionString: process.env.DIRECT_URL });
  try {
    await client.connect();
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(730032)");
    for (const result of await seedCalendar(client)) console.log(result.alreadySeeded ? `${result.year}: already filled` : `${result.year}: ${result.added} dates added, ${result.skipped} left as they were`);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    // Never log a connection string or driver error containing credentials.
    console.error(error instanceof Error ? error.message : "Calendar seeding failed");
    process.exitCode = 1;
  } finally {
    await client.end();
  }
}
