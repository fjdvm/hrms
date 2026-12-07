import type { Database } from "../database";
import type { Staff } from "../portal/client";
import { checkMapping, type Mapping } from "./column-mapping";

type Row = { biometricId: number; date: number; timeIn: number; timeOut: number | null };

/** The mapping remembered for these headings, or null. A stored mapping that no longer fits the table (fewer columns) is treated as none. */
export async function rememberedMapping(db: Database, signature: string, columnCount: number): Promise<Mapping | null> {
  const { rows } = await db.query<Row>(`SELECT biometric_id_column AS "biometricId", date_column AS date, time_in_column AS "timeIn", time_out_column AS "timeOut" FROM public.hrms_attendance_column_mappings WHERE signature = $1`, [signature]);
  return rows[0] ? checkMapping(rows[0], columnCount) : null;
}

/** Remembers HR's mapping for files with these headings, replacing an earlier one. Column positions only: no heading text, file name or value is stored. */
export async function rememberMapping(db: Database, staff: Pick<Staff, "id" | "username" | "name">, signature: string, mapping: Mapping): Promise<void> {
  await db.query(`
    INSERT INTO public.hrms_attendance_column_mappings (signature, biometric_id_column, date_column, time_in_column, time_out_column, saved_by_id, saved_by_name)
    VALUES ($1, $2, $3, $4, $5, $6, $7)
    ON CONFLICT (signature) DO UPDATE SET biometric_id_column = EXCLUDED.biometric_id_column, date_column = EXCLUDED.date_column, time_in_column = EXCLUDED.time_in_column,
      time_out_column = EXCLUDED.time_out_column, saved_by_id = EXCLUDED.saved_by_id, saved_by_name = EXCLUDED.saved_by_name, saved_at = now()`,
  [signature, mapping.biometricId, mapping.date, mapping.timeIn, mapping.timeOut, staff.id ?? staff.username, staff.name]);
}
