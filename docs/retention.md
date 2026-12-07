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

## Erase personal data now (#633)

The Data request dialog on an Employee or Applicant page offers "Erase personal data now" next to "Hold from deletion". It runs the retention routine for that one
record straight away, whatever the period (`eraseRetentionRecord` in `lib/retention/routine.ts`, orchestrated by `lib/retention/erase.ts`), and always for real, even in
report-only mode.

- **Who:** Super Admin, HRMS Manager and Admin who also hold the record's Module (Employee Information or Applications). Checked with the Portal on every call, not only in the page.
- **What:** a separated Employee (Resigned, Terminated, AWOL) or a Rejected or Withdrawn Applicant. An active record, or one under a retention hold, is refused (lift the hold first). A second erase is refused: nothing is left.
- **Dialog:** who asked (the person, their representative, or a government agency or court), the date received (today or earlier), what is erased and what stays (payroll and statutory records until the last working day plus `RETENTION_EMPLOYEES_YEARS`; the minimal rehire record), the identity check (required before the button enables) and an optional remark. The remark is stored in `hrms_data_erasures` for HR only and is never in an Audit Event or log.
- **Careers:** for an Applicant from Careers, HRMS then calls Careers' signed `POST /api/hr-ats/accounts/erase` (needs `CAREERS_URL` and `HR_ATS_WEBHOOK_SECRET`; the Careers side is fjdvm/brenraphaels-ecommerce#468). If Careers cannot be reached, or holds the account, the erasure row stays `pending` and the daily retention job retries it (`retryPendingCareersErasures`); the result dialog says it is pending.
- **Audit:** one `data_erasure.completed` event with the Staff member, the record kind and id, who asked (a fixed code), the date received, and counts. `data_erasure.careers_account_removed` follows when a pending account is finally removed.
- **Cannot be undone.** Files are deleted in file-storage and the personal fields are replaced; a failure on a file leaves the record whole and nothing is saved.

Migration `0075-data-erasures.sql` adds `hrms_data_erasures`. The audit-logs Actions were added by fjdvm/brenraphaels-audit-logs#88.
