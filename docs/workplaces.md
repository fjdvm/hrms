# Workplaces and the POS branch sync: operations note

A **Workplace** is the single list of places people work (see `CONTEXT.md`). The POS owns the stores and bazaars; HRMS owns every other site, such as the main kitchen and the offices. The decision is in `docs/adr/0011-workplaces-are-one-list-the-pos-owns-for-stores-and-hrms-owns-for-the-employee.md`. The code is in `lib/workplaces/`, `lib/pos-caller.ts`, `app/api/pos/branches/changed/route.ts` and the screen at `app/(hrms)/employee-information/workplaces/`.

The POS side is described in the POS team's guide, `api-pos/HRMS-BRANCH-SYNC.md`. The POS never sends the Commissary, because HRMS records kitchen staff under its own "Main kitchen" site.

## How the list reaches HRMS

There are two paths, and both carry the **full** list of stores and bazaars. Both are applied by the same function, `applyPosBranches`, as one statement, so a call can never leave HRMS half updated.

| Path | When | Direction |
| --- | --- | --- |
| **Read** | Once, when someone opens the Workplaces screen. It never repeats on a timer or on focus. | HRMS calls `GET {POS_API_URL}/api-pos/integrations/hrms/branches` |
| **Change call** | When a POS admin adds, renames, retypes, closes or reopens a store or bazaar, or clicks **Sync branches** in the POS. | The POS calls `POST {HRMS address}/api/pos/branches/changed` |

What applying does:

- It adds new POS branches, and updates the name, type and open/closed flag of the ones HRMS already has (matched by `pos_branch_id`).
- It never changes an HRMS site, and it never removes a row (the POS never deletes a branch).
- On a rename, it writes the new name onto the workplace's Employees, Draft Offers and job postings. Sent Offers keep the name they were sent with. A rename is not a transfer, so it writes no employment history.
- It records one Audit event, `workplaces.synced_from_pos`, holding counts only, never names. A list that changes nothing records no event.

### The change call

```
POST /api/pos/branches/changed
Authorization: Bearer <POS_SYNC_KEY>
Content-Type: application/json
```

```json
{
  "sentAt": "2026-12-08T06:30:00Z",
  "change": { "branchId": 7, "kind": "closed" },
  "branches": [
    { "branchId": 2, "branchName": "Cainta Branch",  "branchType": "Store",  "isActive": true  },
    { "branchId": 7, "branchName": "SM Bazaar 2026", "branchType": "Bazaar", "isActive": false }
  ]
}
```

`change.kind` is one of `added`, `renamed`, `retyped`, `closed`, `reopened` or `resync`. A `resync` comes from the POS's Sync branches button and has `branchId: null`. HRMS only checks that the kind is valid and then applies `branches`.

`proxy.ts` lets this path through without a session, and the route checks the key itself. Nothing in the body is logged.

| Answer | Meaning | What to do |
| --- | --- | --- |
| `200 { "applied": { "added", "renamed", "closed", "reopened" } }` | Applied. The POS shows `X-Hrms-Sync: ok`. | Nothing. |
| `401` | The key is missing or wrong, or `POS_SYNC_KEY` is unset or shorter than 32 characters. | Check that both sides have the same key. |
| `400` | The body or the list failed validation (see below). Nothing was saved. | Tell the POS team. |
| `409` | A POS branch has the same name as an HRMS site. Nothing was saved. | Rename the HRMS site, then ask the POS admin to click Sync branches. |
| `503` | The database failed. Nothing was saved. | Retry with Sync branches. |

The list is validated strictly (`lib/workplaces/pos-branches.ts`), and any problem rejects all of it: a `branchId` that is not a positive whole number or is repeated; a name that is empty, longer than 100 characters, or repeated (ignoring case and spacing); a type other than `Store` or `Bazaar`; a flag that is not a boolean; or any extra field.

The POS does not retry on its own. A missed call is fixed by the next Sync branches click in the POS, or the next time someone opens the Workplaces screen.

### The read

`posApiClient().branches()` in `lib/pos-api-client.ts` makes one attempt with a 20-second timeout and no retries, so the screen is never held up by a sleeping POS. The screen shows the stored list straight away, and then:

| Message | Cause |
| --- | --- |
| Stores and bazaars are up to date with the POS (date). | The read worked. |
| Couldn't reach the POS. Showing the list from (date). | A timeout, a network failure or a 5xx. The POS on Render's free plan can take about a minute to wake, so open the screen again a minute later. |
| The POS sent a list HRMS could not use. | 401 (a wrong `POS_HRMS_SERVICE_KEY`), 400, or a list that failed validation. |
| A POS branch has the same name as an HRMS workplace. Rename the HRMS one. | A name clash, as with the 409 above. |
| The POS is not set up for HRMS yet. | `POS_API_URL` or `POS_HRMS_SERVICE_KEY` is not set. |

## Staff reassignments from the POS

When a staff member is assigned to another store or bazaar in the POS, the POS calls `POST /api/pos/staff/reassigned` with the same key. HRMS then moves the linked Employee to that workplace (ADR 0012). The code is in `lib/workplaces/pos-staff-move.ts` and `app/api/pos/staff/reassigned/route.ts`.

```json
{ "sentAt": "2026-12-09T06:30:00Z", "portalUserId": "8b1f…", "branchId": 5, "previousBranchId": 2, "assignedAt": "2026-12-09T06:30:00Z" }
```

- HRMS finds the Employee through the account's active POS account link, and the workplace by `pos_branch_id`.
- It writes `workplace_id` and the Branch text together as the actor **POS**. The employment history then shows "Changed branch" by POS, effective the Manila day of `assignedAt`.
- Every outcome is a `200 { "outcome": … }`, so the POS counts the call as delivered:

| `outcome` | What happened | What HR does |
| --- | --- | --- |
| `moved` | The Employee now works at the new workplace. | Nothing. |
| `unchanged` | They were already there. | Nothing. |
| `not-linked` | No Employee holds this POS account. | Link the account under POS account links. The next reassignment then applies. |
| `unknown-workplace` | HRMS has no workplace for the branch. | Ask the POS admin to click Sync branches and assign again, or open Workplaces. |
| `closed-workplace` | The workplace is closed in HRMS. | Nothing changes. Check the branch with the POS team. |
| `not-working` | The Employee has resigned, been terminated or is AWOL. | Nothing changes. |

- It answers `401` for a missing or wrong key, `400` for a body that fails validation (a missing or extra field, an id that is not a positive whole number, an empty Portal user id, or a time that is not a date), and `503` when the database fails.
- The POS doesn't send a call for an assignment to the Commissary, for re-saving the same branch, or for removing an assignment. It doesn't retry. **Sales at a different branch** in Needs attention still catches a missed move.

## The settings

| Variable | Meaning | Secret |
| --- | --- | --- |
| `POS_SYNC_KEY` | The key the POS sends on the change call. It must equal the POS's `HRMS_API_KEY` and be at least 32 random characters. | Yes |
| `POS_API_URL`, `POS_HRMS_SERVICE_KEY` | Already used for POS sales (`docs/pos-sales.md`), and also used for the read. | The key is |

The POS needs `HRMS_API_BASE_URL` set to the HRMS address (`https://hrms.buildwrite.me`, with no path) and `HRMS_API_KEY`. Until both are set, the POS reports HRMS as `off`, sends nothing, and only the read on screen open keeps HRMS current.

All of these are server-side settings only. Never use a `NEXT_PUBLIC_` variable for them, and never log, return or commit a key. Hand keys over privately, never in chat, a ticket, email or a commit. Without `POS_SYNC_KEY`, the change call is refused and the read still works.

## Turning it on

1. Generate a new key (for example `openssl rand -base64 48`) and hand it over privately: `POS_SYNC_KEY` in HRMS and `HRMS_API_KEY` in the POS.
2. Set `POS_SYNC_KEY` in the HRMS production environment and redeploy. Setting a production secret needs the owner's approval of the exact command.
3. The POS team sets `HRMS_API_BASE_URL` and `HRMS_API_KEY` and restarts the POS API.
4. The POS admin clicks **Sync branches**. The POS should report the branches as sent to HRMS, and every store and bazaar should appear on the Workplaces screen as "managed in POS".
5. Run **Link existing records** on the Workplaces screen to link the Branch and Location text that was typed before Workplaces existed.

## Rotating the change-call key

1. Agree a moment with the POS team. The old key stops working as soon as either side changes.
2. Replace `POS_SYNC_KEY` in HRMS and redeploy. The POS team replaces `HRMS_API_KEY` at the same time.
3. Ask the POS admin to click Sync branches. It should report HRMS as sent. While the keys differ, POS saves still succeed and show "HRMS sync failed", and the read on screen open still works.

## Turning it off

Remove `POS_SYNC_KEY` and redeploy, and every change call gets a 401. Alternatively, the POS team removes `HRMS_API_KEY`, and the POS stops calling. HRMS keeps its stored list either way, and the read on screen open still works as long as `POS_API_URL` is set.

## Joint test checklist

- [ ] The change call with no key or a wrong key gets 401, and nothing changes.
- [ ] Opening Workplaces shows every POS store and bazaar, read-only and labelled "Store · managed in POS" or "Bazaar · managed in POS". The Commissary is not there.
- [ ] Add a store in the POS. The POS shows `X-Hrms-Sync: ok`, and the store appears in the Branch, Location and Offer dropdowns.
- [ ] Rename it. The new name shows on the Employee, the job posting and the Draft Offer, and no employment history is written.
- [ ] Close it. It shows as Closed, drops out of the dropdowns, and its working Employees, Draft Offers and Open postings appear in Needs attention. The Employee still saves when the workplace is left unchanged.
- [ ] Reopen it. It is back in the dropdowns, and the Needs attention item clears.
- [ ] Toggle "Allow multiple employees" in the POS. The POS shows `X-Hrms-Sync: skipped`, and HRMS receives nothing.
- [ ] Use a wrong key. The POS save still succeeds and the admin sees "HRMS sync failed". After the key is fixed, Sync branches succeeds.
- [ ] Assign a cashier whose POS account is linked to another store in the POS. The POS shows `X-Hrms-Outcome: moved`, and the Employee's Branch changes, with an employment-history entry by POS.
- [ ] Assign a cashier whose POS account isn't linked. The POS shows `X-Hrms-Outcome: not-linked`, and nothing changes in HRMS.
- [ ] Draft Offer: change its workplace (audited as `offer.workplace_changed`), then send it. The workplace is then locked, and the job posting is unchanged.

## Not built yet

The **Transfer** (HR records a new workplace with an effective date, and the Portal account follows). See the last section of ADR 0011. A POS reassignment moves the Employee in HRMS (ADR 0012), but it doesn't move the Portal account.
