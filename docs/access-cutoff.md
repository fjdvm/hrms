# Access cut-off for leavers (ticket #673, spec #626)

HRMS asks the Portal to cut a leaver's login. The Portal side is auth tickets #351 and #352 (`docs/integrations/access-cutoff.md` in the Portal repo).

| Event | Request |
| --- | --- |
| Resignation recorded | cut at the end of the last working day, Manila time (`last_working_day + 1`, 00:00 Manila) |
| Last working day changed | replaces it with the new moment |
| Resignation cancelled | withdraws it |
| Status set to Terminated or AWOL | cut now |
| Status corrected away from Terminated or AWOL | withdraws it |

## How it stays reliable

- Triggers on `hrms_resignations` and `hrms_employees.status` queue the request in `hrms_access_cutoffs` in the same statement as the change, so a Portal failure never blocks the resignation or the status change. One row per Employee: the request HRMS last made.
- Right after the commit `syncAccessCutoff` sends it. The Portal finds the User by Account request reference first, then work email. `404` means no account: recorded as nothing to cut, not an error.
- An unconfirmed request is resent with backoff (1, 2, 4 … minutes, capped at 3 hours) by `GET /api/cron/access-cutoffs`, run every 15 minutes by `.github/workflows/access-cutoffs.yml`. These are delivery retries, never reads of Portal data (ADR-0005). A newer request is never confirmed by the answer to an older one; a stale answer queues the newer request to be sent again.
- While unconfirmed, the Employee page shows "Access removal pending" with Retry now, and Needs attention shows a line for HR. Both clear when the Portal confirms.
- `access_cutoff.requested`, `access_cutoff.withdrawn` (status corrections) and `access_cutoff.confirmed` are Audit Events with ids and flags only. The resignation page shows "Access scheduled" once the Portal holds the cut-off.
