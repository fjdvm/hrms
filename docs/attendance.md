# Attendance page

`/attendance`, under Employee in the sidebar, for Staff who hold the **Attendance** Module (checked with the Portal on every load; the page redirects anyone else). It reads the existing import records (`hrms_performance_imports` and `hrms_performance_attendance`) and the Employee records, and writes nothing, so it works before any new import exists.

- **Stat cards:** the latest import's period, working Employees (Probationary or Regular) with a Biometric ID out of all working Employees, and how many still need one.
- **Imports tab:** one row per past import: file, period and people (from the rows it still holds; a dash when a later import replaced them all), rows, rejected, who imported and when (Manila time).
- **Without Biometric ID tab:** working Employees with no ID, each linking to the record. `?tab=without`.
- **Search** filters the rows already on the page in the browser; it makes no request.
- **Header buttons** (Import attendance, Export payroll inputs) are drawn disabled until the tickets that deliver their dialogs land (spec #634).

## Biometric ID

Employment section of the Employee record, edited with the rest of Employment by Staff who hold Employee Information. Digits only, at most 12; empty clears it. One Employee per number: a duplicate answers "Already used by another Employee." and saves nothing (unique index `hrms_employee_biometric_id_unique`). Migration `0076-biometric-id.sql` adds the column and the index, and teaches the Employee change trigger to store the field as `biometricId` redacted, so the number is never in `hrms_employee_audit`, the Activity tab or any log. The retention routine clears it when it erases an Employee's data.
