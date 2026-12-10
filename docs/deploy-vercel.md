# Deploying HRMS on Vercel

HRMS runs on Vercel at `https://hrms.buildwrite.me` and signs in through the Azure Portal
(`https://portal.buildwrite.me`) and the API gateway (`https://api.buildwrite.me`).

1. In the owner's second Vercel account (`judenitram08-3882`), import `fjdvm/hrms` as a new project
   (framework Next.js, defaults otherwise).
2. **Before the first build**, add every variable in `.env.production.example` for the Production
   environment. `NEXT_PUBLIC_HRMS_URL` is baked in at build time.
3. Do **not** set `HRMS_DEV_BYPASS`; the app throws on a Vercel deployment if it is set.
4. `vercel.json` registers one Cron job: `/api/cron/job-postings`, daily at `0 0 * * *` (00:00 UTC),
   which closes Job Postings past their deadline. Vercel sends `CRON_SECRET` as a bearer token.
5. Add the domain `hrms.buildwrite.me` to the project (CNAME at Namecheap) once deployed. The Portal
   already has `https://hrms.buildwrite.me/api/portal/callback` registered.
6. For the POS branch sync, set `POS_SYNC_KEY` (at least 32 random characters, the same value as the
   POS's `HRMS_API_KEY`) and give the POS team `https://hrms.buildwrite.me` for its
   `HRMS_API_BASE_URL`. Without the key, the POS change call is refused and the Workplaces screen
   still reads the POS list when it opens. See `docs/workplaces.md`.

## Function region

`vercel.json` pins the functions to `sin1` (Singapore) because the Neon database is in
`ap-southeast-1` (Singapore). Without it Vercel runs them in its default region (`iad1`, Washington, D.C.), and
every database query crosses the Pacific. If the database ever moves, move this region with it.
