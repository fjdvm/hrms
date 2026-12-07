# Retention (specs #628, tickets #629 and #630)

A daily protected job keeps personal data only as long as it is needed. Nothing is touched before its period ends.

## The job

`GET /api/cron/retention` runs daily at 03:30 Manila time from `.github/workflows/retention.yml` (a schedule, never polling: ADR-0005). It needs
`Authorization: Bearer $CRON_SECRET`, like the other cron routes, and the repository variable `HRMS_URL` and secret `CRON_SECRET`. It:

1. ends retention holds whose end date has passed (`retention_hold.expired` Audit Event each);
2. runs every rule in `lib/retention/rules.ts` through `runRetention` (`lib/retention/routine.ts`): skip a held record, delete its files through
   file-storage's Delete, clean the related data, then mark the record anonymized. A record with a file that did not delete is left whole for the next run.
   A repeat run changes nothing and one failing record never stops the others;
3. records one `retention.run_completed` Audit Event per data type with counts and `report_only` only.

## Settings

| Variable | Default |
| --- | --- |
| `RETENTION_APPLICATIONS_YEARS` | 1 (years after a Rejected or Withdrawn decision) |
| `RETENTION_EMPLOYEES_YEARS` | 5 (years after the last working day) |
| `RETENTION_CAREERS_ACCOUNTS_YEARS`, `RETENTION_PORTAL_USERS_YEARS`, `RETENTION_AUDIT_EVENTS_YEARS` | 2, 1, 2 (their rules are separate tickets) |
| `RETENTION_REPORT_ONLY` | unset. `true` runs everything except the changes and returns the same counts |

## Rules

- **Applications** (`rules/applications.ts`): Careers and HR-added Applications that are Rejected or Withdrawn. The name and email read `[removed]`, the profile
  snapshot keeps only the expected salary and the date available, the documents snapshot is emptied, notes, rejection reasons, interview private notes and
  links, Offer details, replies and documents are cleared, and the files are deleted (an account document another open Application still uses is kept).
  Stage, dates and Job Posting stay, so hiring reports still count it. A Hired Application follows the Employee rule.
- **Employees** (`rules/employees.ts`): Resigned, Terminated or AWOL once the period after the last working day (or the date the status was set) has passed.
  The record keeps the name (the returning-applicant check still matches it), position, branch, dates, pay terms and the rehire answer. Contact details, address,
  birthday, sex, civil status, Government IDs, the emergency contact, the reason for leaving, remarks, certificates and every file are removed.
- A record with an active **retention hold** is skipped by both.
