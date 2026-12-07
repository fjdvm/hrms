# A previous employee is matched by normalised name on an indexed lookup, not by email

A new Application is checked against past employees so HR notices a returning person before hiring them again. The check compares the **first and last word of the name after trimming, collapsing spaces and folding case and accents** (`hrms_name_key` in migration 0069), through an expression index on `hrms_employees`. It runs as one `INSERT … SELECT` in a trigger on the Careers and manual Application tables, so receiving an Application is one indexed lookup and never waits on a scan.

We rejected matching on email. Applicants change email addresses between jobs, so an old address rarely matches, and the whole point is to catch the person who comes back under a new one. We also rejected a scan or a background job over all Employees: it makes receiving an Application depend on the table size, or delays the flag until after HR has looked.

## Consequences

- A name match is a **hint, not a fact**. Two people can share a name, and a person can be known by a middle name. So a match only raises an open flag that HR confirms ("same person") or dismisses ("not the same person", permanent for that Application). A mobile number that matches (last ten digits) is shown as a hint, never used to match.
- A name the check misses (a changed surname, a nickname) is handled by "Link a former employee": HR finds the person by name or Employee ID and raises the same flag by hand.
- Only the first and last word count, so a middle name or initial never splits a match. A single-word name matches only a single-word name.
- A past employee is anyone whose status is Resigned, Terminated or AWOL, or who has a completed resignation. The Employee made from the very Application being checked is never a match.
- The badge and banner show who the match is, never how the employment ended. Only after HR confirms, and only to Staff holding Employee Information, are the previous status, rehire eligibility and the rehire remark shown. The reason for leaving is never shown. A warning appears only when the person was marked not eligible for rehire, and it never blocks an action.
- Dismissal is kept: running the backfill or the check again never re-raises a dismissed flag.
