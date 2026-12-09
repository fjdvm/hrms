# A POS reassignment moves the linked Employee to the new workplace

ADR 0011 made HRMS the owner of an Employee's current workplace. It said a POS reassignment would never be applied on its own: HRMS would flag "Sales at a different branch" and HR would confirm. In practice the branch manager moves cashiers in the POS first, and HR then had to repeat each move in HRMS by hand. This ADR supersedes that part of ADR 0011.

When a staff member is assigned to another store or bazaar in the POS, the POS calls `POST /api/pos/staff/reassigned` (key `POS_SYNC_KEY`, as for the branch change call) with the Portal user id, the new and previous POS branch ids and the time of the assignment. HRMS finds the Employee linked to that POS account (an active POS account link) and moves them to the workplace that mirrors the branch, when their position is Cashier. It writes the workplace and the Branch text together in one statement, as the actor **POS**, so the Employee change trigger writes the employment-history entry (effective on the Manila day of the assignment) and the Employee audit row, exactly as an HR edit would.

The POS answer is always 200 with an outcome, because the call was delivered and the remaining cases are for HR to handle in HRMS:

- `moved`, or `unchanged` when HRMS already had them there.
- `not-cashier`: only a Cashier follows the POS. Any other position (a manager, an HRMS role) stays where HR put them and HR moves them in HRMS.
- `not-linked`: no Employee holds that POS account. HR links it under POS account links.
- `unknown-workplace` or `closed-workplace`: HRMS has no open workplace for the branch. Nothing changes. Sync branches in the POS fixes an unknown one.
- `not-working`: the Employee has resigned, been terminated or is AWOL. Their record stays as it is.

## Consequences

- HRMS still owns the Employee's workplace for everything the POS does not know about: HRMS sites (main kitchen, offices), every position except Cashier, people with no POS account, and any correction HR makes afterwards. A later HR edit wins until the next POS reassignment.
- The POS sends no call for an assignment to the Commissary, for re-saving the same branch, or for removing an assignment. Being unassigned in the POS does not mean the person stopped working there.
- The POS does not retry a failed call. **Sales at a different branch** in Needs attention stays as the safety net for a missed move.
- No Audit event is sent to the audit-logs service. The move is recorded in the Employee audit trail and the employment history, as every Employee edit is.
- The Portal account does not follow. The **Transfer** with a Portal push (ADR 0011) is still not built.
- After a move the route revalidates the Employee Information pages, so the list, the profile card and the employment history show the new workplace on the next visit.
- The Branch field of a Cashier is locked in the Employee edit form and refused by the server (`branch-locked`), because the POS is the source of truth for a Cashier's workplace. HR can change it only together with a position that is not Cashier.
