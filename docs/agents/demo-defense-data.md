# Demo data for the defense

Synthetic data for presentations: 30 applicants across the pipeline (New 6, Screening 7, Interview 8, Offer 5, Rejected 4), 50 hired Employees (Probationary or Regular), 20 Employees onboarding, plus Performance (attendance and `In review` Evaluations for the 50 hired Employees). Timelines differ per person (application, screening, interview, offer, start date).

## Run it

```
HRMS_ALLOW_DEMO_SEED=true DIRECT_URL=<non-pooled url> node scripts/demo-defense.mjs status
HRMS_ALLOW_DEMO_SEED=true DIRECT_URL=<non-pooled url> node scripts/demo-defense.mjs seed   [--host=<db host>]
HRMS_ALLOW_DEMO_SEED=true DIRECT_URL=<non-pooled url> node scripts/demo-defense.mjs seed-more   [--batch=N] [--host=<db host>]   # the next 100 people (101-200 for N=1)
HRMS_ALLOW_DEMO_SEED=true DIRECT_URL=<non-pooled url> node scripts/demo-defense.mjs seed-trainings [--host=<db host>]
HRMS_ALLOW_DEMO_SEED=true DIRECT_URL=<non-pooled url> node scripts/demo-defense.mjs seed-sales [--host=<db host>]
HRMS_ALLOW_DEMO_SEED=true DIRECT_URL=<non-pooled url> node scripts/demo-defense.mjs remove [--host=<db host>] [--include-submitted]
```

A non-local database needs `--host=<its host>`, which the script prints first. Seeding twice is refused. Both scripts are a single SQL statement (`scripts/demo-defense/seed.sql`, `remove.sql`), so they also run through the Neon connector when Postgres is unreachable.

## Markers (how removal finds the rows)

Applications use `added_by_name = 'Demo seed (defense)'` and `demo-defense-NNN@example.test`; Employees use `hired_by_name = 'Demo seed (defense)'`, number `DEMO-NNN` and the same email pattern. Job postings are `demo-defense-*`, Performance rows use `source_ref`/`actor_id = 'demo-defense'`. Removal never matches by date or count.

## Safety

- No email can leave: addresses are `@example.test`, queued staff notifications are marked delivered, no offer emails, no Portal accounts.
- No government IDs (they need the encryption key), no file ids, no POS sales (importing POS replaces `hrms_pos_sales_daily` for its date range).
- Nothing is submitted. A submitted Evaluation is permanent; if one was submitted for a demo Employee, `remove` stops unless `--include-submitted`.
- Rows in `hrms_employee_audit` created by the seed are deleted so the demo does not appear as real activity.

## Known side effects

- Account request numbers (`RQ-xxxx`) leave a gap after removal because the sequence is consumed.
- While seeded, the 50 hired Employees appear in the real current Performance period roster.
- Employees seeded earlier by `seed-employees.mjs` and the `hrms-employee-demo` posting are untouched.

## Mock POS sales (`seed-sales`, run after `seed`)

Fills the Top sales card. Top sales ranks only linked cashiers, and nobody is a cashier until a weight set gives sales a weight, so the script also adds one weight set for the Cashier position (name `Demo defense: Cashier`, `created_by_id = 'demo-defense'`; sales 10, the other KPIs scaled). It adds a POS account (`demo-defense-pos-NNN`) and an active link per demo Cashier, one import record (`imported_by_id = 'demo-defense'`) and daily sales for each day that cashier was present, at the existing POS branches (which it does not change). `remove` deletes all of it, including the weight set.

- It refuses to run if a Cashier weight set already exists, so HR's own configuration is never overwritten.
- While it is in place the demo Cashier set applies to real Cashiers too. With no sales target set, sales is not applicable to scoring. A scoring-test shows the demo cashiers' outcomes unchanged.
- **Import POS sales deletes the demo sales for the date range it imports**, so run `seed-sales` after the last import before the defense.
- If a real Evaluation is submitted under the demo set, `remove` stops with a message and removes nothing, because a submitted Evaluation keeps pointing at its weight set.
- Direct database writes record no audit events for the weight set or links.

## More people (`seed-more`) and ube production Trainings (`seed-trainings`)

`seed-more` is `seed.sql` run with `demo.batch = N` (the runner sets it), which seeds people `N*100+1` to `N*100+100` with the same mix: 30 applicants, 50 hired, 20 onboarding, with their own timelines. Numbers are unique across batches (`DEMO-101`, `demo-defense-101@example.test`), job postings are shared, and each batch has its own attendance import (`source_ref` `demo-defense-N`). One `remove` takes every batch. Re-running the same batch is refused.

`seed-trainings` adds 12 Trainings about making Bren Raphael's ube products and handling their batches (ube halaya cooking, receiving purple yam, batch coding and traceability, GMP, packaging and labeling, batch sampling and shelf life, sanitation between batches, FIFO and dispatch, deviations and recall drills, a cancelled pastry session, two more upcoming and an orientation for new hires). Nine are held, three are upcoming (dates are relative to today). Assignments go to demo Employees by department, held ones have every result marked (so none shows "Results not marked") with some feedback, and those inside the current Evaluation period feed the Training completion KPI. Run it after the batches you want assigned. Real Trainings are never touched; the Trainings carry `created_by_name = 'Demo seed (defense)'`.

- **Reminders:** the scheduled job would email an upcoming Training's assignees the day before. The demo addresses never receive mail, so each upcoming assignment gets a Reminder notice already marked Sent for the Training's date, and the job skips them (a test proves it and has a control). The notice log therefore shows sent reminders that did not happen.
- **`remove`:** deletes the demo Trainings with their assignments and notices. A real development need or suggestion that recommended a demo Training keeps everything except the optional link to it.
- **`seed-sales`** can be run again after `seed-more`: it adds sales only for demo Cashiers that have no POS link yet.
