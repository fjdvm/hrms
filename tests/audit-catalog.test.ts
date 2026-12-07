import { readdir, readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { FORBIDDEN_LEAVING_METADATA, HRMS_ATTENDANCE_ACTIONS, HRMS_BULK_ACCOUNT_ACTIONS, HRMS_EMPLOYEE_IMPORT_ACTIONS, HRMS_ERASURE_ACTIONS, HRMS_LEAVING_ACTIONS, HRMS_RETENTION_ACTIONS } from "@/lib/audit-catalog";

const LIB = new URL("../lib/", import.meta.url);
const sources = async () => Promise.all((await readdir(LIB)).filter((name) => name.endsWith(".ts"))
  .map(async (name) => ({ name, text: await readFile(new URL(name, LIB), "utf8") })));
const LEAVING_PREFIX = /^(resignation|access_cutoff|certificate_of_employment|previous_employee_flag|rehire_record)\./;

it("every leaving or returning Action HRMS sends is in its copy of the audit-logs catalog", async () => {
  const sent = (await sources()).flatMap(({ text }) => [...text.matchAll(/action: "([a-z_]+\.[a-z_]+)"/g)].map((match) => match[1])).filter((action) => LEAVING_PREFIX.test(action));
  expect(sent).toEqual(expect.arrayContaining(["resignation.recorded", "resignation.edited", "resignation.cancelled", "access_cutoff.withdrawn"]));
  for (const action of sent) expect(HRMS_LEAVING_ACTIONS as readonly string[], action).toContain(action);
});

it("the copy has no duplicates and every Action is a dotted lowercase name", () => {
  expect(new Set(HRMS_LEAVING_ACTIONS).size).toBe(HRMS_LEAVING_ACTIONS.length);
  for (const action of HRMS_LEAVING_ACTIONS) expect(action).toMatch(/^[a-z_]+\.[a-z_]+$/);
});

it("the metadata keys the resignation writes send are counts, ids and flags only", async () => {
  const keys = (await sources()).filter(({ name }) => name.startsWith("resignation-")).flatMap(({ text }) =>
    [...text.matchAll(/jsonb_build_object\('metadata', jsonb_build_object\(([\s\S]*?)\)\)`/g)].flatMap((match) => [...match[1].matchAll(/'([a-z_]+)'/g)].map((key) => key[1])));
  expect(keys.length).toBeGreaterThan(5);
  for (const key of keys) expect(FORBIDDEN_LEAVING_METADATA.test(key), key).toBe(false);
});

it("every bulk Account request Action HRMS sends is in its copy of the audit-logs catalog, and its metadata is counts only", async () => {
  const files = (await sources()).filter(({ text }) => /action: "account_request\./.test(text));
  const sent = files.flatMap(({ text }) => [...text.matchAll(/action: "(account_request\.[a-z_]+)"/g)].map((match) => match[1]));
  expect(sent).toEqual(expect.arrayContaining(["account_request.bulk_requested", "account_request.bulk_no_account_needed"]));
  for (const action of sent) expect(HRMS_BULK_ACCOUNT_ACTIONS as readonly string[], action).toContain(action);
  const keys = files.flatMap(({ text }) => [...text.matchAll(/metadata: \{([^}]*)\}/g)].flatMap((match) => match[1].split(",").map((part) => part.split(":")[0].trim())));
  expect(keys.sort()).toEqual(["count", "not_sent_count", "requested_count"]);
  for (const key of keys) expect(FORBIDDEN_LEAVING_METADATA.test(key), key).toBe(false);
});

it("every retention Action HRMS sends is in its copy of the audit-logs catalog, and its metadata is ids, counts and flags only", async () => {
  const nested = await Promise.all((await readdir(new URL("retention/", LIB))).filter((name) => name.endsWith(".ts")).map(async (name) => ({ name, text: await readFile(new URL(`retention/${name}`, LIB), "utf8") })));
  const files = [...(await sources()), ...nested].filter(({ text }) => /action: "retention/.test(text));
  const sent = files.flatMap(({ text }) => [...text.matchAll(/action: "(retention[a-z_]*\.[a-z_]+)"/g)].map((match) => match[1]));
  expect([...new Set(sent)].sort()).toEqual([...HRMS_RETENTION_ACTIONS].sort());
  const keys = files.flatMap(({ text }) => [...text.matchAll(/metadata: \{([^}]*)\}/g)].flatMap((match) => match[1].split(",").map((part) => part.split(":")[0].trim()).filter(Boolean)));
  expect(keys.length).toBeGreaterThan(8);
  for (const key of keys) expect(FORBIDDEN_LEAVING_METADATA.test(key.replace(/^files_deleted_count$/, "deleted_count")), key).toBe(false);
});

it("every erasure Action HRMS sends is in its copy of the audit-logs catalog, and its metadata is ids, counts, a date and fixed codes only", async () => {
  const text = await readFile(new URL("retention/erase.ts", LIB), "utf8");
  const sent = [...text.matchAll(/action: "(data_erasure\.[a-z_]+)"/g)].map((match) => match[1]);
  expect([...new Set(sent)].sort()).toEqual([...HRMS_ERASURE_ACTIONS].sort());
  const keys = [...text.matchAll(/metadata: \{([^}]*)\}/g)].flatMap((match) => match[1].split(",").map((part) => part.split(":")[0].trim()).filter(Boolean));
  expect(keys.length).toBeGreaterThan(6);
  for (const key of keys) expect(FORBIDDEN_LEAVING_METADATA.test(key.replace(/^files_deleted_count$/, "deleted_count")), key).toBe(false);
});

it("every attendance Action HRMS sends is in its copy of the audit-logs catalog, and its metadata is counts only", async () => {
  const nested = await Promise.all((await readdir(new URL("attendance-import/", LIB))).filter((name) => name.endsWith(".ts")).map(async (name) => ({ name, text: await readFile(new URL(`attendance-import/${name}`, LIB), "utf8") })));
  const files = [...(await sources()), ...nested].filter(({ text }) => /action: "(attendance_file|biometric_id|payroll_inputs)\./.test(text));
  const sent = files.flatMap(({ text }) => [...text.matchAll(/action: "((?:attendance_file|biometric_id|payroll_inputs)\.[a-z_]+)"/g)].map((match) => match[1]));
  expect(sent).toEqual(expect.arrayContaining(["attendance_file.imported", "biometric_id.linked"]));
  for (const action of sent) expect(HRMS_ATTENDANCE_ACTIONS as readonly string[], action).toContain(action);
  const keys = files.flatMap(({ text }) => [...text.matchAll(/'metadata', jsonb_build_object\(([\s\S]*?)\)\)`/g)].flatMap((match) => [...match[1].matchAll(/'([a-z_]+)'/g)].map((key) => key[1])));
  expect(keys.sort()).toEqual(["linked_count", "rejected_count", "replaced_count", "usable_count"]);
  for (const key of keys) expect(FORBIDDEN_LEAVING_METADATA.test(key), key).toBe(false);
});

it("the employee import Action HRMS sends is in its copy of the audit-logs catalog, and its metadata is three counts only", async () => {
  const text = await readFile(new URL("employee-import/summary-audit.ts", LIB), "utf8");
  const sent = [...text.matchAll(/action: "(employees\.[a-z_]+)"/g)].map((match) => match[1]);
  expect(sent).toEqual(["employees.imported"]);
  for (const action of sent) expect(HRMS_EMPLOYEE_IMPORT_ACTIONS as readonly string[], action).toContain(action);
  const keys = [...text.matchAll(/'metadata', jsonb_build_object\(([\s\S]*?)\)\)/g)].flatMap((match) => [...match[1].matchAll(/'([a-z_]+)'/g)].map((key) => key[1]));
  expect(keys.sort()).toEqual(["created_count", "ready_count", "rejected_count"]);
  for (const key of keys) expect(FORBIDDEN_LEAVING_METADATA.test(key), key).toBe(false);
});
