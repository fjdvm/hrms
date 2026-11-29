# POS sales in Performance: operations note

HRMS reads each cashier's sales from the POS cashier sales API for two things in Performance: the **Sales KPI** and the **Top sales** card. The decision is in `docs/adr/0008-hrms-reads-pos-sales-through-the-pos-cashier-sales-api.md`; the words are in `CONTEXT.md`. The POS and the Portal are not changed. The code is `lib/pos-api-client.ts` (request, timeout, retries), `lib/pos-api-rows.ts` (validation) and `lib/pos-reader.ts`.

## The contract

The contract is the POS team's setup guide, "HRMS setup guide: POS cashier sales API" (dated 2026-11-29, held by the POS development team and linked from #560). It replaces the database-role contract. What HRMS relies on:

- **One read-only endpoint.** `GET /api-pos/integrations/hrms/cashier-sales?from=yyyy-MM-dd&to=yyyy-MM-dd`, at most **62 days** a call, `from` and `to` inclusive Manila days. `GET /health` needs no key. The development address is on the POS team's free Render plan; they give the production address at go-live.
- **One credential.** The HRMS service key, sent as `Authorization: Bearer <key>`. The routes accept only this key, and it opens nothing else in the POS.
- **The response.** A header (`definition`, `timeZone`, `from`, `to`, `generatedAt`) and `rows[]`, one per cashier, branch and Manila business day with a sale or a refund: `businessDate`, `staffId` (1000 and up), `portalUserId` (string, or null when the POS has no record of the staff number), `branchId`, `branchName`, `branchType` (`Store` or `Bazaar`), `orders`, `grossSales`, `refundAmount`, `netSales`. No customer data, and no void or refund counts. A missing row means zero.
- **The sale definition, `net-sales-v1`**, worked out by the POS: Store orders at a branch (a bazaar is a branch of type `Bazaar`) that are Completed, Refund Requested or Refunded with at least one item, counted on the Manila day the order was placed; each refund counts on the Manila day it was approved, against the original cashier and branch; net sales is gross minus refunds, so a day can be negative. HRMS takes the numbers as they come and does not recompute them. A changed `definition` stops the import.
- **Changes.** The POS team tells HRMS before changing the fields or the rules, and a rule change gets a new `definition`.

HRMS validates every response strictly (`lib/pos-api-rows.ts`): a missing or extra field, a wrong kind of value, a day outside the range asked for, a duplicate row, or net sales that do not equal gross minus refunds is rejected as a changed response, and nothing is saved.

## The two settings

| Variable | Meaning | Secret |
| --- | --- | --- |
| `POS_API_URL` | The POS API's base address, with no path (for example the Render address). | No |
| `POS_HRMS_SERVICE_KEY` | The HRMS service key. | Yes |

Both are server-side only, in the production environment of the HRMS deployment (see `docs/deploy-vercel.md`), and never `NEXT_PUBLIC_` variables. The key is never logged, returned, put in an error or sent to a browser. With either unset, an import says the POS is not configured and saves nothing. Never commit a value; `.env.example` and `.env.production.example` list the names only.

## Errors and retries

| What happens | HRMS shows | Retried |
| --- | --- | --- |
| Timeout (90 seconds), network failure or a 5xx | POS unreachable | Twice, after 10 and then 30 seconds |
| 401: key missing, wrong or not set up in the POS | POS key rejected | Never |
| 400: bad dates or a range over 62 days | POS unreachable (it means HRMS asked wrongly; tell the developers) | Never |
| `definition` other than `net-sales-v1`, or a response of an unknown shape | POS rules changed | Never |
| No address or key set | POS not configured | Never |

Every error saves nothing, and the stored figures stay as they were. The first call after the POS has been idle can take about a minute while it wakes, so a first read may need a retry. A read can take up to about 310 seconds, and the Performance page sets a 300 second maximum duration (`app/(hrms)/performance/page.tsx`); confirm that limit against the hosting plan. A longer wait ends as POS unreachable.

## Before the first import

1. The POS team has cleared test data from the POS, created the key, handed it over privately and given the **go-live date** and the production address.
2. `POS_API_URL` and `POS_HRMS_SERVICE_KEY` are set in the HRMS production environment and the app is redeployed.
3. HR has set the **POS go-live date** in KPI Setup. Until it is set, Import POS sales is refused, and no import reads a day before it.
4. HR has linked each cashier's POS account to their Employee (POS account links). Sales of an account with no link are not counted for anyone; the import preview names those accounts.

## How to run an import

An import runs only when a Staff member who holds Performance clicks **Import POS sales** in the Performance header. Nothing runs on a timer.

1. Click Import POS sales. HRMS reads the previous and the current Manila month in one call, always both, because a late refund can reach back.
2. Read the preview: the totals, the POS sale rules version, the POS accounts that are not linked to an Employee, and the POS accounts with no Portal user (named by staff number, branch, orders and net sales, and never saved). Nothing is saved yet.
3. Click Confirm import to save. It is one transaction: the import record, the branches, the daily figures (upserted by cashier, branch and day) and the audit entry. A day the POS no longer returns is removed, so a stored figure never outlives its source.
4. An error saves nothing. Try again later, or tell the POS team what the message names.

A month stays **Provisional** on the Top sales card until an import that ran after the month ended has covered all of it, so run an import early in the following month. A Sales KPI is Not applicable until an import has run after its period ended. The interface calls behind the dialog are `previewPosImport`, `importPosSales` and `listPosImports` in `lib/performance.ts`.

## How to rotate the key

1. The POS team creates a new key (a random string of at least 32 characters) in the POS API's settings and hands it to the HRMS owner privately, never in chat, a ticket, email or a commit. The old key stops working once the POS API restarts with the new value, so agree the moment.
2. Replace `POS_HRMS_SERVICE_KEY` in the production environment and redeploy so the new value is read. Setting a production secret needs the owner's approval of the exact command.
3. Open Import POS sales and read the preview, which checks the connection and the key without saving anything. Cancel it, or confirm if an import was due anyway.
4. The POS team confirms the old key no longer works.

If the key may have leaked, tell the POS team at once and rotate. It only reads cashier sales and opens nothing else in the POS. To switch the feature off without a code deploy, remove either setting: the next import says the POS is not configured and nothing else changes.

## How to reconcile

Reconciliation is a manual step with no screen. Do it on the POS development data first, and before any real Employee is scored.

1. Run an import and confirm it, so the month is stored.
2. In the POS, run the **Sales Report** for the same month and branch, filtered to Store/Walk-in sales. Its figure is gross minus discounts minus returns.
3. Compare it with the HRMS net sales for that branch and month. The preview's totals give the month; Top sales shows each Cashier's figure for it.
4. Explain any difference. The one expected cause is orders with no cashier staff number, which the POS leaves out of the endpoint; other causes are refunds approved in a later month and a bazaar branch not yet mapped to an HRMS branch.
5. Record the result (the month, the branches compared, both figures and who checked) in the reconciliation ticket.

If the figures differ for a reason that is not understood, do not score real Employees on the Sales KPI: leave its weight at 0.

## The POS team's test checklist

Before go-live the POS team and HR run the checklist in section 7 of the setup guide on the development API: no key and a wrong key get 401, the right key gets 200 with `net-sales-v1`, bad dates get 400, a cold start succeeds within the timeout or on a retry, a sale shows on its day with the tester's Portal id, a refund shows on its approval day, a void appears nowhere, a re-import gives the same totals, every Portal id matches an Employee, and one branch and month equal the Sales Report.
