import { EMPLOYMENT_END_SQL } from "../../employment-end";
import { placeholderColumns, type RetentionRule } from "../routine";
import { clearEmployeeData, employeeFileIds } from "./employee-data";

/**
 * Employees who left (Resigned, Terminated or AWOL), once the period after the last working day has passed. The record keeps the name (so the returning
 * applicant check still finds them), the position, branch, dates, pay terms and the rehire answer; contact details, address, birthday, sex and civil
 * status are removed. Nothing is touched before the period ends, so payroll and statutory records stay until then.
 */
export const employeesRule: RetentionRule = {
  dataType: "employees", table: "public.hrms_employees", key: "id", holdKind: "employee",
  ...(() => {
    const columns = placeholderColumns(["email", "mobile", "home_address", "address_street", "address_barangay", "address_city", "address_province", "address_zip"]);
    return { set: `${columns.set}, birthday = NULL, sex = NULL, civil_status = NULL`, pending: "email IS DISTINCT FROM $2" };
  })(),
  async findDue(db, cutoff, onlyId) {
    const { rows } = await db.query<{ id: string }>(`SELECT e.id::text AS id FROM public.hrms_employees e
      WHERE e.status IN ('Resigned', 'Terminated', 'AWOL') AND e.email <> '[removed]' AND (${EMPLOYMENT_END_SQL})::date <= $1::date AND ($2::text IS NULL OR e.id::text = $2) ORDER BY e.id`, [cutoff.toISOString().slice(0, 10), onlyId ?? null]);
    const due = [];
    for (const row of rows) due.push({ id: row.id, fileIds: await employeeFileIds(db, row.id) });
    return due;
  },
  related: clearEmployeeData,
};
