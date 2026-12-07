import type { Database } from "../../database";
import { RETENTION_PLACEHOLDER, placeholderColumns, type DueRecord, type RetentionRule } from "../routine";
import { applicationFileIds, clearApplicationData } from "./application-data";

/** The Applications that were Rejected or Withdrawn on or before the cutoff. A Hired Application follows the Employee rule instead. */
async function dueFrom(db: Database, sql: string, cutoff: Date, onlyId?: string): Promise<DueRecord[]> {
  const { rows } = await db.query<{ id: string }>(sql, [cutoff.toISOString(), onlyId ?? null]);
  const due: DueRecord[] = [];
  for (const row of rows) due.push({ id: row.id, fileIds: await applicationFileIds(db, row.id) });
  return due;
}

/**
 * Careers Applications. The profile snapshot keeps only the expected salary and the date available (what the hiring reports use), the name and email
 * read "[removed]" and `retiredAt` marks it done; the documents snapshot is emptied.
 */
export const careersApplicationsRule: RetentionRule = {
  dataType: "applications", table: "public.applications", key: "id", holdKind: "applicant",
  set: `profile_snapshot = jsonb_strip_nulls(jsonb_build_object('fullName', $2::text, 'email', $2::text, 'retiredAt', to_char(statement_timestamp(), 'YYYY-MM-DD'),
    'expectedSalary', profile_snapshot->'expectedSalary', 'availableFrom', profile_snapshot->'availableFrom')), documents_snapshot = '[]'::jsonb`,
  pending: `NOT (profile_snapshot ? 'retiredAt') AND status IN ('Rejected', 'Withdrawn')`,
  findDue: (db, cutoff, onlyId) => dueFrom(db, `SELECT id::text FROM public.applications WHERE status IN ('Rejected', 'Withdrawn') AND NOT (profile_snapshot ? 'retiredAt') AND updated_at <= $1::timestamptz AND ($2::text IS NULL OR id::text = $2) ORDER BY id`, cutoff, onlyId),
  related: clearApplicationData,
};

/** HR-added Applications (negative ids). Only Rejected ones exist; the unique email index ignores "[removed]". */
export const manualApplicationsRule: RetentionRule = {
  dataType: "applications", table: "public.hrms_manual_applications", key: "id", holdKind: "applicant",
  ...(() => {
    const columns = placeholderColumns(["full_name", "email", "mobile", "address"]);
    return { set: `${columns.set}, referred_by = CASE WHEN source = 'Referral' THEN $2 ELSE NULL END`, pending: columns.pending };
  })(),
  findDue: (db, cutoff, onlyId) => dueFrom(db, `SELECT id::text FROM public.hrms_manual_applications WHERE status = 'Rejected' AND full_name <> '[removed]' AND updated_at <= $1::timestamptz AND ($2::text IS NULL OR id::text = $2) ORDER BY id`, cutoff, onlyId),
  related: clearApplicationData,
};

/** Marks the Application a retired Employee was hired from: the same snapshot rule as above, whichever source it came from. */
export async function retireApplicationRow(db: Database, applicationId: string): Promise<void> {
  for (const rule of [careersApplicationsRule, manualApplicationsRule]) {
    await db.query(`UPDATE ${rule.table} SET ${rule.set} WHERE ${rule.key} = $1::int AND (${rule.pending.replace(" AND status IN ('Rejected', 'Withdrawn')", "")})`, [applicationId, RETENTION_PLACEHOLDER]);
  }
}
