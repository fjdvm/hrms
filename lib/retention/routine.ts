import type { Database } from "../database";
import { retentionCutoff, type RetentionConfig, type RetentionDataType } from "./config";

const IDENTIFIER = /^[a-z_][a-z0-9_.]*$/;
const safe = (name: string) => { if (!IDENTIFIER.test(name)) throw new Error("Unsafe identifier in a retention rule"); return name; };

/** The fixed value every personal text field is replaced with. */
export const RETENTION_PLACEHOLDER = "[removed]";

/** What a run returns. Counts only: never a name, a file name or a remark. `failed` also counts records left for the next run. */
export type RetentionCounts = { due: number; held: number; anonymized: number; filesDeleted: number; failed: number };
export const emptyCounts = (): RetentionCounts => ({ due: 0, held: 0, anonymized: 0, filesDeleted: 0, failed: 0 });

/** A record that is due: its id and the ids of its files in file-storage. */
export type DueRecord = { id: string; fileIds: string[] };

/**
 * One data type's rule, in its own small module. `set` is the SET clause that anonymizes the record's personal fields (`$2` is the placeholder; whatever
 * it does not touch is kept) and `pending` is the condition that is true until that has been done, so a record done once is never found again.
 * `related` cleans the personal data held in other tables for the record; it runs before the record itself is marked, so a failure there leaves the
 * record for the next run. `findDue` returns the records whose anchor date is on or before `cutoff` and that are still pending.
 * `holdKind` says which kind of record a retention hold can sit on (none for data without holds).
 */
export type RetentionRule = {
  dataType: RetentionDataType;
  table: string;
  key: string;
  set: string;
  pending: string;
  holdKind?: "employee" | "applicant";
  /** `onlyId` narrows it to one record (an erasure on request); the other conditions still apply. */
  findDue(db: Database, cutoff: Date, onlyId?: string): Promise<DueRecord[]>;
  related?(db: Database, id: string): Promise<void>;
};

/** `SET` and `pending` for text columns that become the placeholder. */
export const placeholderColumns = (columns: readonly string[]) => ({
  set: columns.map((column) => `${safe(column)} = $2`).join(", "),
  pending: columns.map((column) => `${safe(column)} IS DISTINCT FROM $2`).join(" OR "),
});

/** Deletes one file through file-storage's Delete. Resolves true when the file is gone (an already-deleted file counts), false when it is not. */
export type DeleteFile = (fileId: string) => Promise<boolean>;
/** Whether an active retention hold sits on this record. */
export type IsHeld = (kind: "employee" | "applicant", id: string) => Promise<boolean>;

export type RetentionContext = { db: Database; config: RetentionConfig; now: () => Date; deleteFile: DeleteFile; isHeld: IsHeld };


/** Marks the record anonymized; a record already done changes nothing. Returns whether it changed. */
async function anonymize(db: Database, rule: RetentionRule, id: string) {
  const { rows } = await db.query<{ ok: boolean }>(`UPDATE ${safe(rule.table)} SET ${rule.set} WHERE ${safe(rule.key)} = $1 AND (${rule.pending}) RETURNING true AS ok`, [id, RETENTION_PLACEHOLDER]);
  return rows.length > 0;
}

/**
 * Runs one rule: skips a held record, deletes the record's files, then anonymizes its personal fields. A record with a file that is not deleted is
 * left whole for the next run; a failure on one record never stops the rest. Running it again changes nothing more. In report-only mode it runs the
 * same logic and returns the same counts without deleting or changing anything.
 */
export async function runRetention(rule: RetentionRule, context: RetentionContext): Promise<RetentionCounts> {
  const counts = emptyCounts();
  const due = await rule.findDue(context.db, retentionCutoff(context.config, rule.dataType, context.now()));
  for (const record of due) {
    counts.due += 1;
    try {
      await processRecord(rule, record, context, counts);
    } catch {
      counts.failed += 1;
    }
  }
  return counts;
}

/** One record through the rule: the hold check, its files, then its personal fields. Adds to `counts`; a record with an undeleted file counts as failed. */
async function processRecord(rule: RetentionRule, record: DueRecord, context: RetentionContext, counts: RetentionCounts): Promise<void> {
  if (rule.holdKind && (await context.isHeld(rule.holdKind, record.id))) { counts.held += 1; return; }
  if (context.config.reportOnly) { counts.filesDeleted += record.fileIds.length; counts.anonymized += 1; return; }
  let deleted = 0;
  let allGone = true;
  for (const fileId of record.fileIds) {
    if (await context.deleteFile(fileId)) deleted += 1; else allGone = false;
  }
  counts.filesDeleted += deleted;
  if (!allGone) { counts.failed += 1; return; }
  await rule.related?.(context.db, record.id);
  if (await anonymize(context.db, rule, record.id)) counts.anonymized += 1;
}

/** A cutoff no anchor date passes: an erasure on request does not wait for the retention period. */
const NO_WAIT = new Date("9999-12-31T00:00:00Z");

/**
 * Erases one record now, with the same steps as the retention jobs and whatever the period. `found` is false when no such record is still waiting to be
 * erased (already erased, or not covered by this rule). The counts are those of a normal run: `held` when a hold stopped it, `failed` when a file could
 * not be deleted and the record is untouched. Always runs for real, whatever report-only says.
 */
export async function eraseRetentionRecord(rule: RetentionRule, id: string, context: RetentionContext): Promise<{ found: boolean; counts: RetentionCounts }> {
  const counts = emptyCounts();
  const [record] = await rule.findDue(context.db, NO_WAIT, id);
  if (!record) return { found: false, counts };
  counts.due = 1;
  await processRecord(rule, record, { ...context, config: { ...context.config, reportOnly: false } }, counts);
  return { found: true, counts };
}

/** Runs every rule and returns the counts per data type; rules of one data type (two sources of Applications) add up. */
export async function runAllRetention(rules: readonly RetentionRule[], context: RetentionContext) {
  const results: Partial<Record<RetentionDataType, RetentionCounts>> = {};
  for (const rule of rules) {
    const counts = await runRetention(rule, context);
    const total = results[rule.dataType] ??= emptyCounts();
    for (const key of Object.keys(counts) as (keyof RetentionCounts)[]) total[key] += counts[key];
  }
  return results;
}
