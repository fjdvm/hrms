# Third-party notices

## date-holidays (Philippine holiday data)

`lib/ph-holidays.ts` reads the Philippine holidays from the [`date-holidays`](https://github.com/commenthol/date-holidays) library (pinned in `package.json`, server side only).

- Authors: the date-holidays contributors. The Philippine data is based on [Public holidays in the Philippines](https://en.wikipedia.org/wiki/Public_holidays_in_the_Philippines) (see `node_modules/date-holidays/data/countries/PH.yaml`).
- Licence: ISC for the code and CC-BY-SA-4.0 for the data (<https://creativecommons.org/licenses/by-sa/4.0/>).
- What HRMS does with it: it maps each day to a holiday kind (Regular, Special non-working, Special working), drops days that are not days off (Easter Sunday and observance days), renames some days (for example "Day of Valor" to "Araw ng Kagitingan") and flags the Eid dates as estimates. These are changes to the data. The result is stored as rows in HRMS's own Company calendar, which HR can edit.
- The data is not redistributed outside HRMS. Whether CC-BY-SA's share-alike clause is affected by the calendar rows is for the company's legal review to confirm (tracked in the holiday-data review ticket).
