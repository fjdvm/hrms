# HR Report (Dashboard export)

The Dashboard's Export button opens the HR Report dialog: PDF (signed, from the browser's print), Excel, or CSV. It covers the selected Dashboard Range against the Previous period, with one numbered section per Module the Staff member holds: Job Postings, Applications, Interviews, Offers, Employee Information, Employee Onboarding, Performance, Training, Attendance, and Needs attention (filed under Dashboard). Counts only: no names, pay, ID numbers or contact details.

## Setup

- Set `HR_REPORT_ROLES` on the Container App, for example `Admin, HRMS Manager` (comma-separated, case and extra spaces ignored). Unset means nobody can export. Changing the Container App's settings needs the owner's approval. See [ADR 0013](adr/0013-hr-report-is-limited-to-named-roles.md).
- Apply `migrations/0082-staff-signatures.sql` (one row per Staff member for the Saved signature). Applying a production migration needs the owner's approval for that exact command.
- Audit: the Action `hr_report.exported` must be in the audit-logs catalog first (`brenraphaels-audit-logs`); `lib/audit-catalog.ts` is HRMS's copy.

## Rules

- **Formats.** PDF carries the signature and is made by the browser's print (the file name is the page title). Excel is one "HR Report" sheet with no signature. CSV is the hiring cards, as the Export always was.
- **Failure.** If any section cannot be read, the whole export fails. There is no partial report.
- **Audit.** One event per export, queued before the file or print is returned, with only the range, format, whether it is signed and the section count.
- **Signature.** Drawn or uploaded (PNG, JPG or WEBP, up to 2 MB). It stays in the browser unless the Staff member ticks Save for next time, which keeps one Private File in file-storage. Replacing or deleting it deletes the old File. It is never put in an Audit Event or a log. The retention job does not remove it yet (follow-up).
- **Data gaps.** A posting records no closing date, so Closed and Filled are "as of" counts. Interviews record no cancellation, so none is reported. Withdrawn Applications have no date, so Withdrawn is "as of". Attendance counts only up to the last imported date and uses the latest company period's grace minutes.
