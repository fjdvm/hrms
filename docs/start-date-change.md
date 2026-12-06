# Change start date (ticket #664, spec #624)

While an Employee is **Onboarding**, HR with Employee Information can change the start date from the Employment card
(`components/employees/change-start-date.tsx`). The server (`lib/employee-start-date.ts`) checks the Module with the Portal on every
call and refuses once the Employee is no longer Onboarding.

One statement (`lib/start-date-change-write.ts`) does all of this together or nothing:

- the start date changes, and the probation end date moves by exactly the same number of days (no probation stays none);
- a row is added to `hrms_employee_start_date_changes` (old and new dates, probation dates, remark, optional proof, who, when);
- the Employee's audit trail records the `startDate` and `probationEndDate` edits (the `hrms_employee_changes` trigger);
- one Audit event, `employee.start_date_changed`, is queued with ids, a day count and flags only (never the remark, file name or dates);
- the applicant email is queued in `hrms_offer_emails` when the toggle is on (the new date only).

There is no limit on the number of changes. The Start date history dialog lists every change, newest first, then the original date from
the accepted Offer. A proof file is uploaded in two steps (file-storage address, then browser PUT) and opens through
`/api/employees/<id>/start-date/<change>/proof`.

## What follows the new date

- The nightly activation (`lib/employee-activation.ts`) and the Performance roster read `hrms_employees.start_date`, so they follow it.
- An open Account request is not touched: `access_needed_from` keeps its date.

## Portal finding: administrators are not told

The Portal ↔ HRMS Account request contract (hrms#315) cannot carry "the start date changed":

- `POST /api/integrations/account-requests` stores `employee.startDate` once, at creation; there is no update call.
- `POST …/<reference>/remind` ignores its body and sends the Portal's fixed reminder text, and HRMS limits it to one per 24 hours.

HRMS therefore does not message the Portal. The follow-up is
[brenraphaels-authentication-microservice#361](https://github.com/fjdvm/brenraphaels-authentication-microservice/issues/361),
which asks the Portal for a call that updates the start date and tells its administrators. HRMS will call it from the change once it exists.
