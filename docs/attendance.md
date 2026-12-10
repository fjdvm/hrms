# Attendance page

`/attendance`, under Performance in the sidebar, for Staff who hold the **Performance** Module (attendance is Performance data, so there is no Attendance Module) (checked with the Portal on every load; the page redirects anyone else). It reads the import records (`hrms_performance_imports` and `hrms_performance_attendance`) and the Employee records; only the import dialog below writes.

- **Stat cards:** the latest import's period, working Employees (Probationary or Regular) with a Biometric ID out of all working Employees, and how many still need one.
- **Imports tab:** one row per past import: file, period and people (from the rows it still holds; a dash when a later import replaced them all), rows, rejected, who imported and when (Manila time).
- **Without Biometric ID tab:** working Employees with no ID, each linking to the record. `?tab=without`.
- **Search** filters the rows already on the page in the browser; it makes no request.
- **Header buttons:** Import attendance opens the dialog below. Export payroll inputs opens the export dialog below (ticket #640).

## Biometric ID

Employment section of the Employee record, edited with the rest of Employment by Staff who hold Employee Information. Digits only, at most 12; empty clears it. One Employee per number: a duplicate answers "Already used by another Employee." and saves nothing (unique index `hrms_employee_biometric_id_unique`). Migration `0076-biometric-id.sql` adds the column and the index, and teaches the Employee change trigger to store the field as `biometricId` redacted, so the number is never in `hrms_employee_audit`, the Activity tab or any log. The retention routine clears it when it erases an Employee's data.

## Import attendance (ticket #637)

Four steps in one dialog (`components/attendance/import-dialog.tsx`); nothing is saved before the last button.

1. **Choose the file.** `.xls`, `.xlsx` or `.csv`, up to 25 MB; the extension decides the type. The browser PUTs it straight to file-storage (Private, Temporary; ADR-0003), which checks the real type and scans for malware. A malware hit, an unreadable file, or an unavailable scanner each get their own message and nothing is read. A safe file is read in memory and recognised: sheet, period and people are shown.
2. **Checking the file** is the pause while step 1 runs.
3. **Link Biometric IDs** appears only when the file holds a number no Employee has. Rows are matched by Biometric ID only, never by the name in the file. When exactly one working Employee without an ID has the printed first name, that Employee is pre-selected as **Suggested**; HR confirms or changes it. Others show **Needs a choice**. HR can instead tick *Skip rows for IDs I leave unlinked* (those days are rejected). Confirmed links are saved with the rows, in the same Employee audit trail as editing the field.
4. **Check before importing:** people, usable rows, rejected rows grouped by reason, rows that replace an earlier import, days with a time-in and no time-out (HR resolves them in Performance), and, when the rows do not reach the file's period, how many days are not covered (missing data, not absences).

Confirm writes the rows through the same tables Performance reads (`hrms_performance_attendance`, one row per Employee and date, a repeat replaces), adds the import record and the Performance audit row, then deletes the file. The Attendance page and Without Biometric ID tab refresh. Every call re-checks the Attendance Module with the Portal, re-reads the file and re-applies HR's choices, so a preview is never trusted at save time.

**Audit Events** (Module "Attendance Biometrics", counts only): `attendance_file.imported` {usable_count, rejected_count, replaced_count} and `biometric_id.linked` {linked_count}. A file name, a person's name, a punch time or a Biometric ID is never in an event.

**Layout read** (`lib/attendance-import/scanner-parser.ts`): sheet "Attendance Logs" (or the only sheet of a csv); a period text `YYYY-MM-DD ~ YYYY-MM-DD`; a header row of day numbers; per person a row with `ID:` and `Name:`, then rows whose day cells hold punches (`HH:MM`, one per line). The first punch of a day is the time-in and the last the time-out (a single punch is a time-in with no time-out). Any cell that is not a time rejects that day.

## Files that are not a scanner export (ticket #639)

A file with no Attendance Logs layout but a plain table (a heading row of three or more columns and rows under it) goes through **Step 2 of 4, Match the columns** (`components/attendance/import-map-step.tsx`). A recognised scanner export never shows it.

- HR says what each column means: **Biometric ID**, **Date** and **Time in** are required, **Time out** is optional, every other column is ignored (a name column is never used to match). Each use can be given to one column only. Headings that clearly name a use are pre-selected.
- Values are read as written and never repaired. Dates: `YYYY-MM-DD` or `YYYY/MM/DD`. Times: `H:MM` or `HH:MM`. A bad date, a bad time, or a time-out that is not later than the time-in is **rejected in the preview with its reason**; a Biometric ID that is not a number is rejected too. The period is the first to the last valid date in the file.
- The rows then go through the same linking, preview and save as a scanner export.
- **Remember this mapping for files with the same columns** (ticked by default) stores the column positions in `hrms_attendance_column_mappings`, keyed by the file's normalised headings. The next file with the same headings skips the step and the mapping is applied automatically. Nothing else is stored: no heading text, file name, value or person. Saving a mapping is not an Audit Event (no new Action): the import itself is audited with counts only.
- Migration `0078-attendance-column-mappings.sql` adds that table. It is forward-only and additive.

## Export payroll inputs (ticket #640)

Export payroll inputs (`components/attendance/export-dialog.tsx`) gives payroll one row per Employee for a **pay period** in **Excel (.xlsx)** or **CSV**. The pay periods are the company Evaluation periods from Performance (an Employee-only period is not offered). It needs the Attendance Module, checked with the Portal on the server for the dialog's reads and for the download (`GET /api/attendance/payroll-inputs?period=<id>&format=xlsx|csv`). The file is built on demand and never stored.

- **Employees:** Probationary and Regular Employees whose start date is on or before the period's end. Those with counts come first by name; those with no attendance, or no shift set, are listed at the end with **No data** in every count column and the reason in *Note*. They are never shown as absent.
- **Columns:** Employee number, Name, Branch, Days present, Absences, Lates, Late minutes, Undertime minutes, Approved leave days, Holidays, Overtime hours, Days with no data, Note. No pay rate, deduction, tax or ID number is ever in the file. A text cell that starts with `=`, `+`, `-` or `@` is written with a leading apostrophe so it stays plain text; Excel and CSV carry the same cells.
- **Rules** (`lib/payroll-export/counts.ts`, the same as scoring's): a counted day is a scheduled day (the Employee's working days from their start date, minus company holidays and closures) that is not excused. *Present* has a time-in and a time-out. *Late* is a time-in after the shift start plus the period's grace minutes (exactly at that time is on time); *Late minutes* are measured from the shift start. *Undertime minutes* are minutes before the shift end; *Overtime hours* are minutes after it on present days, in hours to two decimals. *Approved leave* is HR's Excused days for the period (leave is not in HRMS). *Holidays* are the company's days off on a day the Employee works. *Absences* are counted days up to the last imported date with no time-in, with a time-in and no time-out, or marked Absent by HR.
- **No data, not absence:** a counted day after the last imported date in the period is *Days with no data*. An Employee HR confirmed had no attendance counts as absent through the covered days, as in scoring.
- **Warning:** when attendance stops before the period ends or an Employee has none, the dialog says how far attendance covers, how many days have no import yet, and how many Employees are listed at the end.
- **Audit:** `payroll_inputs.exported` (Module *Attendance Biometrics*) with the period (`YYYY-MM-DD/YYYY-MM-DD`), the format and the Employee count, queued before the file is returned; the Staff member's name is the Actor. Never a file name, person name, punch time, Biometric ID or pay.
