import type { Database } from "../database";
import { retentionCutoff, type RetentionConfig, type RetentionDataType } from "./config";

/** The fixed value every personal text field is replaced with. */
export const RETENTION_PLACEHOLDER = "[removed]";

/** What a run returns. Counts only: never a name, a file name or a remark. `failed` also counts records left for the next run. */
export type RetentionCounts = { due: number; held: number; anonymized: number; filesDeleted: number; failed: number };
export const emptyCounts = (): RetentionCounts => ({ due: 0, held: 0, anonymized: 0, filesDeleted: 0, failed: 0 });

/** A record that is due: its id and the ids of its files in file-storage. */
export type DueRecord = { id: string; fileIds: string[] };

/**
 * One data type's rule, in its own small module. `table` and `key` name the record, `personal` lists the text columns that hold personal data
 * (everything else is kept), `holdKind` says which kind of record a retention hold can sit on (none for data without holds).
 * `findDue` returns the records whose anchor date is on or before `cutoff` and that are not already anonymized.
 */
export type RetentionRule = {
  dataType: RetentionDataType;
  table: string;
  key: string;
  personal: readonly string[];
  holdKind?: "employee" | "applicant";
  findDue(db: Database, cutoff: Date): Promise<DueRecord[]>;
};

/** Deletes one file through file-storage's Delete. Resolves true when the file is gone (an already-deleted file counts), false when it is not. */
export type DeleteFile = (fileId: string) => Promise<boolean>;
/** Whether an active retention hold sits on this record. */
export type IsHeld = (kind: "employee" | "applicant", id: string) => Promise<boolean>;

export type RetentionContext = { db: Database; config: RetentionConfig; now: () => Date; deleteFile: DeleteFile; isHeld: IsHeld };

const IDENTIFIER = /^[a-z_][a-z0-9_.]*$/;
const safe = (name: string) => { if (!IDENTIFIER.test(name)) throw new Error("Unsafe identifier in a retention rule"); return name; };

/** Sets each personal column to the placeholder; a record already anonymized changes nothing. Returns whether it changed. */
async function anonymize(db: Database, rule: RetentionRule, id: string) {
  const sets = rule.personal.map((column) => `${safe(column)} = $2`).join(", ");
  const unchanged = rule.personal.map((column) => `${safe(column)} IS DISTINCT FROM $2`).join(" OR ");
  const { rows } = await db.query<{ ok: boolean }>(`UPDATE ${safe(rule.table)} SET ${sets} WHERE ${safe(rule.key)} = $1 AND (${unchanged}) RETURNING true AS ok`, [id, RETENTION_PLACEHOLDER]);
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
      if (rule.holdKind && (await context.isHeld(rule.holdKind, record.id))) { counts.held += 1; continue; }
      if (context.config.reportOnly) { counts.filesDeleted += record.fileIds.length; counts.anonymized += 1; continue; }
      let deleted = 0;
      let allGone = true;
      for (const fileId of record.fileIds) {
        if (await context.deleteFile(fileId)) deleted += 1; else allGone = false;
      }
      counts.filesDeleted += deleted;
      if (!allGone) { counts.failed += 1; continue; }
      if (await anonymize(context.db, rule, record.id)) counts.anonymized += 1;
    } catch {
      counts.failed += 1;
    }
  }
  return counts;
}

/** Runs every rule and returns the counts per data type. No rule is registered yet; each data type's ticket adds its own. */
export async function runAllRetention(rules: readonly RetentionRule[], context: RetentionContext) {
  const results: Partial<Record<RetentionDataType, RetentionCounts>> = {};
  for (const rule of rules) results[rule.dataType] = await runRetention(rule, context);
  return results;
}
