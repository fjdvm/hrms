import type { Database } from "../database";
import type { Staff } from "../portal/client";
import { checkEmployeeMapping, type EmployeeMapping } from "./mapping";

/** The mapping remembered for these headings, or null. A stored mapping that no longer fits the table (fewer columns) is treated as none. */
export async function rememberedEmployeeMapping(db: Database, signature: string, columnCount: number): Promise<EmployeeMapping | null> {
  const { rows } = await db.query<{ columns: unknown }>(`SELECT columns FROM public.hrms_employee_import_column_mappings WHERE signature = $1`, [signature]);
  return rows[0] ? checkEmployeeMapping(rows[0].columns, columnCount) : null;
}

/** Remembers HR's mapping for files with these headings, replacing an earlier one. Column positions only: no heading text, file name or value is stored. */
export async function rememberEmployeeMapping(db: Database, staff: Pick<Staff, "id" | "username" | "name">, signature: string, mapping: EmployeeMapping): Promise<void> {
  await db.query(`
    INSERT INTO public.hrms_employee_import_column_mappings (signature, columns, saved_by_id, saved_by_name) VALUES ($1, $2::jsonb, $3, $4)
    ON CONFLICT (signature) DO UPDATE SET columns = EXCLUDED.columns, saved_by_id = EXCLUDED.saved_by_id, saved_by_name = EXCLUDED.saved_by_name, saved_at = now()`,
  [signature, JSON.stringify(mapping), staff.id ?? staff.username, staff.name]);
}
