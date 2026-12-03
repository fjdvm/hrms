# Philippine holidays come from the date-holidays library

The Company calendar starts filled with the Philippine holidays of the year, so HR never types them and an Employee is not scored as absent on Christmas Day. The dates come from the maintained [`date-holidays`](https://github.com/commenthol/date-holidays) library: an exact, pinned version, bundled at build time, used on the server only, with no network call and no live service. `lib/ph-holidays.ts` maps it to the Holiday kinds: a public day is Regular (Easter Sunday is dropped), an optional day is Special non-working, and an observance is dropped unless the library notes it as a Special working day.

We rejected keeping our own rules and a yearly list of dates confirmed by hand. It needs a person to check the proclamation every year, and a missed or wrong date silently changes scores. The library already computes the fixed dates and the Easter-based ones and is updated by its maintainers.

## Consequences

- Eid'l Fitr and Eid'l Adha are calculated from the Islamic calendar, but the real day depends on moon sighting and is announced late, so they are Estimated dates until HR corrects them. The library also cannot know a one-off proclamation or a closure: HR adds those in the Company calendar.
- A year is seeded once, by a migration for the current and next year and by the Company calendar page the first time it opens a year with no record. Seeding writes a `calendar-seeded` audit entry with the year, the number of dates and the library version. A date HR removed is not brought back, a manual date on the same day wins, and an edit clears the Estimated mark.
- The version is pinned in `package.json` and exported as `HOLIDAY_LIBRARY`; a test fails when the two differ. Tests also pin the full 2026 and 2027 lists, so a library update that moves a day shows as a diff that a person reviews in the pull request that bumps it.
- The Philippine data is community maintained. That risk is accepted: HR corrects a date in the calendar, and a pull request reviews every library update.
- The library's code is ISC and its data is CC-BY-SA-4.0 (share-alike). It is credited in `docs/third-party-notices.md`. HRMS only fills rows of its own calendar and does not redistribute the data; the company's legal review confirms that reading.
- Scoring is unchanged except for what counts as a Non-working date: Regular and Special non-working holidays, Closures and Other dates, not Special working days.
