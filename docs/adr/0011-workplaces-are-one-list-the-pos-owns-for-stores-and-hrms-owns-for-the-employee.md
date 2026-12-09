# Workplaces are one list: the POS owns stores and bazaars, HRMS owns other sites and each Employee's current workplace

A branch used to be free text in three places (an Employee's `branch`, an Offer's `branch`, a job posting's `location`), so the same place was spelled several ways and an Employee could be a different branch in HRMS than in the POS. Performance then listed one cashier under two branches. A **Workplace** (`hrms_workplaces`) is now the one list of places people work. Employees, Offers and job postings point at one by id (`workplace_id`); the old text columns stay and hold the workplace's current name, so Careers, filters and exports keep working unchanged.

Who owns what:

- **Stores and bazaars** are owned by the POS. HRMS mirrors them (`source = 'pos'`, keyed by `pos_branch_id`), read-only, from the POS branch list: read once when HR opens the Workplaces screen, and applied when the POS calls `POST /api/pos/branches/changed`. A POS rename is written onto the linked records' text but is not a transfer, so it writes no employment history.
- **Other sites** (main kitchen, offices) are owned by HRMS (`source = 'hrms'`): HR adds, renames, closes and reopens them.
- **An Employee's current workplace** is owned by HRMS. The POS knows where someone sold; it does not decide where they work. A POS reassignment is therefore never applied silently: HRMS flags "Sales at a different branch" in Needs attention and HR confirms. (Superseded by ADR 0012: a POS reassignment now moves the linked Employee.)
- **Sales** stay attributed to the branch where they were sold. Top sales shows each cashier once, under their current workplace, with their total and an "Also sold at" note for other branches.

## Consequences

- A workplace is never deleted (the POS never deletes); it is closed. A closed workplace is not offered in a dropdown, and Needs attention lists working Employees, Draft Offers and Open postings still pointing at one. A record that already holds a closed workplace keeps it until HR changes it.
- A name that is not a workplace is refused (employee edit, job posting Location, Draft Offer, import Branch), except the exact text a record already holds, so editing another field never forces a change. Records written before workplaces existed are linked by the **Link existing records** panel on the Workplaces screen: HR confirms each branch text, creates an HRMS site, or skips it. Linking sets `workplace_id` only; it does not rewrite the text or write history.
- Changing a Draft Offer's workplace is audited (`offer.workplace_changed`, ids only). A sent Offer keeps the workplace it was sent with.
- Audit events carry ids and counts only, never a workplace name.
- Not built yet: the **Transfer** (HR records a new workplace and effective date, with a push to the Portal so the account follows), which needs a new Portal call agreed with the Portal developer. Applying a POS reassignment automatically was settled later: superseded by ADR 0012, which moves the linked Employee.
- The change call is authenticated with `POS_SYNC_KEY` (equal to the POS's `HRMS_API_KEY`). Without it the call is refused and the screen's read of the POS list still works.
- Setup, key rotation and the joint test checklist are in `docs/workplaces.md`.
