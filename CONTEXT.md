# HRMS

A staff-facing Human Resource Management system for Bren Raphael's. Its UI shell is copied from CREOMS.

## Language

**Staff**:
A person who signs in through the central Portal and works in HRMS. The Portal calls the same person a User.
_Avoid_: User, admin, Employee

**Portal**:
The central sign-in site that Staff sign in through and are sent into HRMS from. It decides who may open HRMS and which of its Modules. Signing out of HRMS signs the Staff member out of the Portal and every other Bren Raphael's system.
_Avoid_: Auth app, login site

**Module**:
A feature area of HRMS that the Portal grants or revokes per Staff member, shown as one tab in the sidebar. Each HRMS page belongs to exactly one Module. The Modules are Dashboard, Job Postings, Applications, Interviews, Offers, Employee Information, Employee Onboarding, Training and Performance. The Portal and HRMS use the same Module names.
_Avoid_: Permission, feature, section, page

**HR-ATS**:
The company's Applicant Tracking System, which is the Job Postings, Applications, Interviews and Offers Modules of HRMS. It is where Staff author Job Postings and, later, work Applications through the hiring workflow. The Careers site of the e-commerce app reads what HR-ATS publishes.
_Avoid_: ATS app, recruitment app

**Job Posting**:
One open role that Staff author in HR-ATS and Applicants see on the Careers site. It can be started from a Job Template or typed from scratch, and is Draft, Open, Closed or Filled. Staff see the Open status labelled "Published", and publishing a Draft is what makes it Open. Filled means the role was filled by a hire (it becomes Filled when the number of Hired Applications for it reaches its openings; a Closed one stays Closed), and Closed means it ended otherwise (Staff closed it or its deadline passed). Only an Open Job Posting is visible on Careers. HRMS and Careers share one database, so a Job Posting is one record seen by both.
_Avoid_: Job, listing, vacancy

**AI draft**:
Text an AI feature suggests for Staff to read, edit and choose to use: the Summary, Responsibilities, Qualifications and Benefits of a Job Posting (the Job description drafter), or development areas for an Evaluation (Development suggestions). It is shown as a preview first, and nothing changes until a Staff member chooses to use it; using it only fills the form's text fields, which Staff then save or publish with the usual buttons. It is never stored on the Job Posting or shown to Applicants as AI-made. The AI never changes a score, rating, status or published Job Posting and never assigns anyone (ADR 0006). A draft with a flagged phrase (gender, age, marital status, appearance, religion or nationality) is marked "Needs a look" but can still be used.
_Avoid_: Generated posting, AI posting, auto-fill

**Reference ID**:
A random six-character code shown to Staff on an unexpected AI error (the service is busy, the call timed out, or the draft could not be used), so they can give it to support. Support finds that exact attempt in the AI usage log by it. It carries no meaning and no personal data, and is not shown on a refusal such as a reached daily limit. Not the internal error code (`AI-0091` and so on), which Staff never see (`docs/ai-error-codes.md`).
_Avoid_: Error code (to Staff), ticket number, incident ID

**Applicant**:
A person who applies for a job at Bren Raphael's. An Applicant is a person, not a row in the Applicants list; one Applicant who applies to two Job Postings has two Applications. Unrelated to Staff, even for the same person.
_Avoid_: Candidate, user

**Application**:
One Applicant's candidacy for one Job Posting. An Applicant has at most one Application per Job Posting. Each row of the Applicants tab is an Application, and its profile page is the Application's page, with the Applicant's identity shown inside it. The tab is called "Applicants" because that is HR's word for it.
_Avoid_: Applicant (for the row), submission, candidacy

**Stage**:
Where an Application stands in the hiring workflow: New, Screening, Interview, Offer, Hired or Rejected. The tracker on an Application's page labels New as "Applied". An Applicant who withdraws puts the Application in a Withdrawn state that Staff cannot change; it is shown under All only and is not a Stage Staff can move an Application into. The Careers site shows the same value as the Application's status.
_Avoid_: Status (in the HRMS UI), step

**Offer**:
One written job offer made to one Application, with its own status: Draft, Sent, Accepted or Declined. An Application has at most one Offer. Declining moves the Application to Rejected, so it is a Decided offer; accepting leaves the Application at the Offer Stage until Staff mark it Hired. An Offer is created as a Draft for an Application at the Offer Stage with no Offer yet; a Draft can be edited or deleted, and sending it locks its terms. Its terms are monthly salary, start date, employment type, schedule, probation period and who the person reports to. They are delivered in the offer email and shown identically on the Applicant's Careers page; there is no offer letter file. An Offer's reply is final: Accepted and Declined cannot be changed, and the email they send cannot be edited or cancelled once queued. When Staff record a reply they choose when its email goes out; a reply the Applicant makes on Careers sends its email at once. When the Applicant withdraws the Application, its Offer (Draft, Sent or Accepted) shows as Withdrawn, is not counted as waiting for a reply, and allows no further action; it is listed under the Offers tab's Withdrawn tab only, never under All. A Sent Offer past its reply-by date stays Sent and is flagged overdue; nothing expires automatically, Staff can extend the date, and a reply can still be recorded. The Offers tab lists Offers by their status, whereas the Applicants tab lists Applications by their Stage.
_Avoid_: Job offer (alone), Offer Stage (for the Offer itself)

**Training**:
One dated session that Staff with the Training Module create, with a title, description, objectives, one date and time, a Mode (Online or In person), either a venue or an online meeting link, and optional materials. A course that runs on several days or repeats is entered as separate Trainings. Its status is derived, not chosen: Upcoming until its date passes, Completed once its date has passed (Manila time), Cancelled when Staff cancel it with a reason. Rescheduling is not a status; a rescheduled Training stays Upcoming and shows "Rescheduled from" its old date. Once any Employee has a recorded result its date and time can no longer be edited.
_Avoid_: Training program (in the UI), Program, course, class, session (for the record), Rescheduled (as a status)

**Assigned employee**:
An Employee assigned to one Training, with their own status that Staff set after the session from the paper sign-in sheet on the "Mark results" screen: Assigned, Completed (with a completion date), Did not attend, or Cancelled (set automatically when the Training is cancelled). Not the same as the Training's status. Staff may also record the Employee's feedback, a 1 to 5 rating and comments, typed from the paper feedback form. Only Employees can be assigned, never Staff.
_Avoid_: Attendee, participant, trainee, attendance (for Mark results, which is unrelated to the Attendance page)

**Training notice**:
An email to an Assigned employee about a Training: Assignment (sent when Staff assign), Schedule changed, Cancelled (both on by default, and Staff may turn them off), or Reminder (sent automatically 1 day before at 8:00 AM Manila time, and by Staff on demand). Each is Sent, Failed or Retrying (Queued until first tried); a failed one is retried 3 times about 15 minutes apart and then the Employee is listed as Not reached, with a Retry action. An Employee with no email is never sent one and is never counted as Failed or Not reached; they are flagged "Needs printed schedule", with "Reprint schedule" flagged after a change, and Staff print the schedule for them.
_Avoid_: Notification (alone), alert

**Training completion**:
A summary card at the top of the Trainings page, not on the Dashboard and not affected by the Dashboard Range. It shows the Assigned employees marked Completed as a whole percent of the results due for Trainings held this month (Manila time), with "X of Y completed" beneath. Cancelled Assigned employees are not counted. It shows "Nothing to show yet", never 0%, when no Training was held this month. The same measure, for one Employee and one Evaluation period, is the Training completion KPI in Performance: only Trainings whose date has passed within the period count, Cancelled ones are excluded, Did not attend and not yet marked count as not completed, and with nothing due it is "Not applicable", never 0%.

**Performance**:
The Module in which Staff evaluate Employees. Anyone who holds the Performance Module can do everything in it: rate, submit, reopen, set up KPIs, import attendance and flag development needs. There is no separate manager permission and no role names are checked; every action records which Staff member did it.
_Avoid_: HRMS Manager (as the evaluator), Manager flag

**Holiday kind**:
What a Holiday on the Company calendar is: Regular, Special non-working or Special working (pay rules differ, so HR needs to see which). A Holiday always has one; a Closure or an Other date has none. Regular and Special non-working holidays are Non-working dates. A Special working day is shown on the Company calendar but is not a Non-working date: Employees are still scheduled and scored on it. When two holidays share a date, the calendar keeps one row, the Regular one first, and names the other in its notes.

**Seeded holiday**:
A Holiday that HRMS filled into the Company calendar from the Philippine holidays of a year, shown as "Set by HRMS". HRMS fills a year once; HR can then edit, remove or add any date, and a date HR removed is never brought back. A date HR typed shows who added it and when. Unsubmitted Evaluations pick up newly seeded holidays; a submitted one never changes.

**Estimated date**:
A Seeded holiday whose date is calculated, not announced: Eid'l Fitr and Eid'l Adha, which depend on moon sighting. It shows "Estimated" until HR corrects the date, which clears the mark. A one-off proclamation (an extra special day) is not known in advance; HR adds it.

**Evaluation period**:
A date range in Performance, chosen as a Month, a Quarter or a Custom start and end, for which each Employee gets one score. The Employees in it are every Probationary or Regular Employee whose start date is on or before its end date, in any position (Cashier, Staff, Head Cook, a manager); the list is live until an Employee's evaluation is saved, and from then on that Employee stays in the period. The list shows each Employee's location (branch), not their position, and can be filtered by location on the screen. An Employee's scheduled days are the dates in the period, counted from the later of the period's start and the Employee's start date, that fall on their Working days, minus the period's Non-working dates (the Company calendar's holidays and closures: HRMS fills the Philippine holidays in, HR edits, removes or adds any date; a Special working day is not one). Excused days are entered by HR per Employee, because leave is not in HRMS. Not the Dashboard Range.
_Avoid_: Review cycle, appraisal period, scheduled working days (as a number typed in once per period)

**Evaluation**:
One Employee's score and rating for one Evaluation period. Its status is derived, not chosen: Draft until a rating is saved (the Employee shows from the live roster and nothing is stored), In review once a rating is saved or after a reopen, Evaluated once submitted. There is no review button. Submitting locks it and saves the KPI results, the weights and the formulas used; a locked Evaluation does not change when new data is imported. Any Staff member who holds Performance can reopen it with a required reason; it returns to In review, its results are recomputed from current data but keep the weights and formulas saved at the first submission, and the earlier submitted version stays in History. A weight or formula change never alters an Evaluation that has been submitted.
_Avoid_: Appraisal, review (as the record), Evaluated (as a button)

**KPI**:
In Performance, one measure that contributes to an Evaluation's score, with a source (the attendance import, Training completion, or the Staff member's rating), a target and a status of Active or Inactive. Each KPI carries a weight in a weight set. Every period has one default weight set, and HR may create a set for a position that applies when an Employee's position text matches it exactly, ignoring case and extra spaces; no match means the default set. Each set totals 100. A KPI used by an Evaluation can be deactivated but never deleted. Not a Key Summary Card, which is never called a KPI.
_Avoid_: Metric, goal, objective

**Development need**:
A gap that Staff flag for one Employee in one Evaluation period, with the action or Training they recommend: a scheduled Training picked by its title, or the action in words. Only Staff create one, by flagging it, and only for job-related gaps. It can be flagged while the Evaluation is In review or Evaluated. It belongs to the Employee and the period, not to a submitted version, so Submit and Reopen never change it, and a Reopen neither copies nor removes it. A flag never changes the score, the rating or the status, and sends no email. Its source is manual (Staff typed it) or AI (Staff flagged it from a Suggested development area). A Performance holder who lacks the Training Module sees only the titles of scheduled Trainings when picking one (ADR-0004). Trainings are scheduled sessions, not a catalog.
_Avoid_: Action plan, improvement plan, warning, PIP, Training assignment

**Suggested development area**:
What the AI suggests on a submitted (Evaluated) Evaluation: a gap tied to a KPI (for example "Punctuality 88.0, target 100"), a scheduled Training or "No matching Training, consider a session on X", and a one-line reason. It is a suggestion for a person to review, never a rating, and it is separate from a Development need, which exists only once Staff flag one. A suggestion is Pending, Flagged or Dismissed: Flag as need opens the Flag dialog pre-filled and, once saved, makes a Development need marked AI-suggested; Dismiss hides it. Each generated set is saved against the submission version it came from, and Regenerate keeps the old set. The AI never changes a score, rating or status and never assigns a Training (ADR 0006).
_Avoid_: AI recommendation, AI finding, AI rating, Development need (before Staff flag it)

**Cashier**:
In Performance, an Employee whose position matches a weight set that gives the sales KPI a weight above 0 (exact text, ignoring case and extra spaces, as for weight sets). There is no cashier flag, the default weight set never makes anyone a cashier, and with no weighted set nobody is. Only a Cashier can be linked to a POS account, ranked in Top sales or scored on the sales KPI, so the three follow one rule. The Performance list is not limited to Cashiers: every started Employee is evaluated, and a non-Cashier is scored on the KPIs their position's weight set gives them.
_Avoid_: Sales staff, seller, cashier flag

**Cashier for a month**:
Whether an Employee counts as a Cashier for Top sales in one calendar month: the position they held on the last day of the month (today, for the month in progress), read from the Employee history. A Cashier promoted mid-month is not ranked for that month, and a promotion after the month ended does not change a past ranking.
_Avoid_: Cashier of the month

**POS account link**:
The hand-made link from one POS account (a Portal user who rings up sales) to one Employee, made by Staff who hold Performance. An Employee can hold several accounts over time and their sales add up; an account belongs to at most one Employee at a time. Choosing an Employee who already has an account needs the reason "New Portal account for the same person". Unlinking needs a reason (Wrong person linked, Linked to the wrong POS account, or Other with a note), ends the link without deleting it, and removes that account's sales from the Employee, past months included. Every link and unlink is audited. Names of unlinked accounts come from the Portal's staff directory.
_Avoid_: Mapping, assignment, POS user (for the link)

**Linking block**:
The hard rule that an Employee who is not a Cashier cannot be linked to a POS account, shown as "Not a cashier position", with no override.
_Avoid_: Warning, soft check

**POS go-live date**:
The first production day HRMS may read POS sales from, set in KPI Setup and audited. Until it is set, Import POS sales is refused, and no import reads a day before it, so test data in the POS is never read.
_Avoid_: Start date, cutover date

**Stored POS figures**:
What an import saves: one row per POS account, POS branch and Manila business day, with orders, gross sales, refund amount and net sales. They hold no customer data, no order numbers or lines and no Employee id (the Employee is found through the POS account links when the figures are read), and an import can re-create them from the POS. A POS account with sales but no Portal user is named in the import preview and never stored. A run is recorded with who ran it, when, the days read and the result.
_Avoid_: Sales table, synced sales

**Net sales**:
Gross sales minus approved refunds, by the sale definition `net-sales-v1`, which the POS works out and returns (the POS team's setup guide, summarised in `docs/pos-sales.md`; HRMS does not recompute it): Store orders from the POS at a branch (a bazaar is a branch type), Completed, Refund Requested or Refunded with at least one line, counted on the Manila day of the sale, with each refund subtracted on the day it was approved. A day can therefore be negative.

**Sales KPI**:
For a Cashier, the KPI whose source is net sales per present day: net sales in the Evaluation period (all the Employee's linked accounts, all branches) divided by present days from the attendance import, as a percentage of the Sales target, capped at 100, with negative net sales scoring 0. A present day with no orders counts as zero sales. It is Not applicable, with the reason shown and never read as 0, when the Employee has no linked account, the period starts before the POS go-live date, no import ran after the period ended, there are fewer than 5 present days (a placeholder until HR confirms), or no target is set; the other weights are then rescaled to 100. Its weight starts at 0 in every weight set, which keeps it off until HR sets it.
_Avoid_: Sales score, sales rating

**Sales target**:
The one company-wide amount of net sales per present day that scores 100 on the Sales KPI, set in KPI Setup and audited. There is no target per branch.
_Avoid_: Quota, per-branch target

**Top sales**:
A card on the Performance page, below Evaluation progress, that ranks Cashiers by total net sales for one calendar month with its own month selector, per branch (the branch where the sale was made, through the POS branch map): the overall top seller and the top two Cashiers of each branch. Ties share a rank, there is no minimum of present days, and it stores nothing. It is recognition only, never part of an Evaluation, and never called "Employee of the month". Its footer says how many staff with sales are not shown (an account that is not linked, or an Employee who was not a Cashier that month).
_Avoid_: Employee of the month, leaderboard, sales ranking (in the UI)

**Provisional month**:
A Top sales month that no import run in the following month has re-read yet, because voids and refunds can change a month's totals afterwards. The month in progress is always Provisional. A Provisional badge shows on the card until an import that ran after the month ended has covered all of it.
_Avoid_: Draft month, estimate

**Reconciliation**:
A manual step, not a screen: HR compares HRMS net sales per branch and month with the POS Sales Report (Store/Walk-in, gross minus discounts minus returns) and records the result before any real Employee is scored (`docs/pos-sales.md`).
_Avoid_: Sync check, audit

**Probation review**:
An Evaluation of one newly hired Employee, finalized before their probation ends. Its window runs from the Employee's start date to 14 days before their probation end date; the last 14 days are not scored. It is separate from the company-wide Evaluation periods, so it may overlap them and is left out of their averages. It becomes available when the window closes, and it appears in Needs attention until it is Evaluated, marked overdue once the probation end date passes. If HR changes the probation end date, the window follows it until the review is submitted, and then it is frozen. It uses the default weight set unless a position set matches, never a set for one Employee. An Employee with no probation end date has none, and one whose probation ended before Performance went live has none. Planned after the first release of Performance, which has company-wide Evaluation periods only.
_Avoid_: Regularization (until HR defines the outcome of a probation review), probationary evaluation

**Pre-employment Document**:
One of the seven documents an Offer's checklist tracks before Staff may mark the person Hired: résumé, valid ID, NBI clearance, health certificate, SSS, PhilHealth, and Pag-IBIG MID and TIN. Each is Submitted, Requested or Not requested. One the Applicant already sent with the Application starts as Submitted, so Staff can only request the missing ones. An upload counts as Submitted at once, with no Staff approval; Staff can request it again, which resets it to Requested, and the new upload replaces the old file. Not the same as a Required Document, which is what a Job Posting asks for at application time.
_Avoid_: Requirement, onboarding document

**Employee record**:
The record of a person who works for Bren Raphael's, created when Staff mark an Offer's Application as Hired. It carries over the Applicant's details, the Offer's terms and the Pre-employment Documents (their Digital 201 folder), and starts as Onboarding. It is created together with the move to Hired, never separately, with one deliberate exception: an **Imported Employee** is created by an Employee import, with no Application or Offer behind it. Unrelated to Staff, even for the same person. The person behind an Employee record is the **Employee** that Staff assign to Trainings; Employees never sign in to HRMS, and Staff are never assigned to a Training.
_Avoid_: Employee (for the record), Staff

**Employee status**:
One of Onboarding, Probationary, Regular, Resigned, Terminated or AWOL. It is Onboarding from the hire, and leaves Onboarding by itself, never by a button, once the person has a Portal account (or Staff marked them "No account needed") and their start date, a Manila date, has arrived. It then becomes Probationary, or Regular when the Offer had no probation; a Probationary person becomes Regular by itself on their probation end date. Staff set Resigned, Terminated or AWOL (or correct Probationary/Regular) in the Employment section, with an effective date; nobody sets Onboarding by hand. Probationary and Regular together are the started Employees (Performance rosters, POS links); with Onboarding they are the current Employees (Dashboard counts). Before migration 0059 the started status was called Active.
_Avoid_: Active (retired), Probation (that is the Offer's probation period; the status is Probationary)

**Source**:
Where an Application came from: Careers page, Facebook, JobStreet, Walk-in or Referral. Every Application the Applicant submits on the Careers site is "Careers page", even if they first saw the job elsewhere, because the Careers site does not ask. Staff choose the Source when they add an Applicant by hand, and for a Referral they also record who referred the Applicant as free text, not linked to a Staff member. An Application added by hand before Sources were recorded has no Source and is shown as "Unspecified".
_Avoid_: Channel, origin

**Required Document**:
A document an Applicant must upload to apply for a Job Posting. Staff tick from Resume or CV, Valid government ID and Health certificate, and can add their own, such as "NBI clearance". It is always a document; other hiring criteria are not Required Documents.
_Avoid_: Application requirement, attachment

**Document**:
A file an Applicant attached to their profile and sent with an Application, such as a resume or a government ID. Staff open it from the Application's page. It is the file itself, whereas a Required Document is the requirement it answers.
_Avoid_: Attachment, upload, Required Document (for the file)

**Job Template**:
A saved, reusable role definition that Staff start Job Postings from. It exists only because Staff explicitly saved it; typing a Job Posting from scratch never creates one unless Staff choose "Save as template".
_Avoid_: Saved job, preset

**Attendance**:
The Module for employee attendance, opened at /attendance under Employee in the sidebar. Its page shows the latest period imported, how many working Employees have a Biometric ID, who still needs one, the past imports and the Employees Without Biometric ID. Biometrics is not a separate Module and is not part of its name.

**Biometric ID**:
The number the biometric scanner knows an Employee by: digits only, at most 12, and one Employee per number ("Already used by another Employee" otherwise). HR saves, changes or clears it in the Employment section of the Employee record, and it is shown there. A scanner row is matched by this number only, never by the name in the file. It never appears in an Audit Event, the Employee activity or a log, only as set, changed or cleared. Erasing an Employee's data clears it.
_Avoid_: Attendance Biometrics, Biometrics

**Payroll inputs**:
The attendance counts payroll needs for one pay period (a company Evaluation period), downloaded from the Attendance page's Export payroll inputs button as Excel or CSV, one row per Employee: days present, absences, lates (count and minutes), undertime minutes, approved leave (HR's Excused days), holidays and overtime hours, worked out with the same rules as the Performance score. A day after the last imported date is **no data**, never an absence, and an Employee with no attendance or no shift is listed at the end as No data. The file holds counts only: no pay rate, deduction, tax or ID number. Each export is an Audit Event with the period, format and Employee count.
_Avoid_: Payroll export file, Payslip

**Employee import**:
HR's way to bring existing staff into Employee Information from the template (.xls, .xlsx or .csv, up to 25 MB), from the Import employees button. The file is safety-checked, read, and previewed (rows in the file, ready, rejected with each reason, without a Biometric ID); nothing is created until HR confirms, then each ready row becomes an **Imported Employee** in its own transaction. Only Staff holding Employee Information may import. An employee number that already exists is rejected as "Already exists", never overwritten. Government numbers, bank details, addresses and emergency contacts are never read. Each person gets the ordinary Employee-creation entry, and the import itself is one Audit Event (`employees.imported`) with counts only.
_Avoid_: Bulk upload, Mass hire

**Imported Employee**:
An Employee created by an Employee import: no Offer, Application or Portal account behind them, shown as "Account not set up" until HR links an account. Their Offer terms (monthly pay, employment type, schedule text, probation, reports to) are empty and read "Not provided yet" until HR fills them in. They appear in the Employee list, on Performance rosters from their start date and in attendance matching by Biometric ID like any other Employee; they are not a hire, so hiring reports and the Dashboard hiring cards (and the Dashboard's recent-activity "Hired" entries) never count them, and they have no personal email from an Application, so a certificate of employment cannot be emailed to them until one is on record.

**Widget**:
A summary block on the Dashboard that belongs to exactly one Module (Upcoming Events is the one exception) and is shown only to Staff who hold that Module. Until its Module has data, a Widget shows "Nothing to show yet". The Dashboard has no Widget of its own.
_Avoid_: Tile, panel

**Key Summary Card**:
A kind of Widget that shows one headline figure at the top of the Dashboard, with an optional line of detail beneath it. The Key Summary Cards are Open jobs, Applicants, Interviews this week, Offer acceptance, Average time to hire, Total Employee, and Attendance Rate. The hiring cards (owned by Job Postings, Applications, Interviews and Offers, Average time to hire cross-cutting) sit in a row of their own above the rest. Attendance Rate has no owning Module; its audience is every Dashboard holder. Average time to hire and Attendance Rate are hidden: they stay defined but are not drawn on the Dashboard or written by the CSV Export (the HR Report's Excel and PDF may carry them as figures for the range).
_Avoid_: KPI, stat tile, Open Positions (replaced by Open jobs)

**Open jobs**:
A Key Summary Card, owned by Job Postings, that shows how many Job Postings are Open right now, with the openings they list in total and the locations they cover. "Jobs" is only the card's label; the thing counted is the Open Job Posting. It is read from the shared database and is not affected by any date range.

**Applicants**:
A Key Summary Card, owned by Applications, that shows how many Applications were received in the Dashboard Range, including HR-added, rejected and withdrawn ones. Its detail line is the comparison with the Previous period. "Applicants" is only the card's label; the thing counted is the Application.

**Interviews this week**:
A Key Summary Card, owned by Interviews, that shows how many Interviews start in the current Monday-to-Sunday week (Manila time), finished ones included, with how many start today. It shows 0, not "Nothing to show yet", when there are none. It is not affected by the Dashboard Range and makes no comparison.

**Dropped Interview**:
An Interview with no result whose Application has left the Interview Stage (Rejected, Withdrawn, or moved on). It is treated as not taking place: off the list and Calendar and ignored by conflicts, but kept on the Application profile's Interviews table, where its status reads "Dropped". Rescheduling and recording a result are no longer offered.

**Decided offer**:
An Application that reached the Offer Stage and then left it with an answer: reached Hired (accepted) or Rejected (not accepted). It is dated by when it was decided, not when the offer was made. An offer still waiting is not a decided offer. An Applicant who withdraws after an offer has no decision date to read, so is not counted.

**Offer acceptance**:
A Key Summary Card, owned by Offers, that shows accepted decided offers as a whole percent of the decided offers whose decision date is in the Dashboard Range, with "X of Y offers accepted" beneath. Its comparison with the Previous period is in percentage points. It shows "Nothing to show yet", never 0%, when no offer was decided.

**Average time to hire**:
A Key Summary Card, cross-cutting, shown to holders of Applications or Offers, that shows the mean number of whole days (Manila dates) from an Application being received to being Hired, over the Applications Hired in the Dashboard Range. Its comparison with the Previous period says how many days faster or slower. It shows "Nothing to show yet", never 0 days, when nobody was Hired. Currently hidden from the Dashboard.

**Dashboard Range**:
The period the range-dependent Key Summary Cards cover, chosen from the presets This month (default), Last month, Last 30 days, Last 90 days and Year to date, or as a Custom range of two dates no later than today and at most a year apart. It is kept in the URL, anything unknown or invalid means This month, and every date and boundary is in Manila time. This month and Year to date run from the start of the month or year to today; Last 30 and 90 days include today. Only Staff who hold Recruitment and Hiring see the selector.
_Avoid_: Date filter, period (for the range itself)

**Previous period**:
The period a Dashboard Range is compared with. This month is compared with the same days of last month (held at the end of a shorter month), Last month with the month before it, Last 30 or 90 days with the same number of days just before, Year to date with the same days of last year, and a Custom range with the period of the same length just before it. A comparison is left out when either period has no data.

**Detail Widget**:
A kind of Widget that shows more than one headline figure, such as a chart or a list, on the Dashboard beside or below the Key Summary Cards. The Detail Widgets are Hiring pipeline, Needs attention, Applicants by job, Where applicants come from, Upcoming interviews, Headcount Trend, Branch Distribution, Recent Activity, and Upcoming Events. The hiring ones are owned by Job Postings, Applications, Interviews and Offers, and Hiring pipeline and Needs attention are cross-cutting. Headcount Trend is hidden: defined but not placed on the Dashboard. Upcoming interviews and Upcoming Events sit stacked at the top right, beside Total Employee and Recent Activity; Branch Distribution is a full-width row at the bottom. Where a Detail Widget has a headline sentence, it is computed from the data and falls back to a neutral line when there is none. In the code, `Widget` on its own is not used; the Key Summary Cards and the Detail Widgets are separate types.
_Avoid_: Panel, tile

**Headcount Trend**:
A Detail Widget, owned by Employee Information, that shows how the number of Employees changed over the Dashboard Range. People are counted by start date, whatever their status: **Starting headcount** is Employees whose start date is before the range, **Joiners** start inside it, **Ending headcount** is Starting plus Joiners, and **Net change** is Ending minus Starting. An Employee hired but starting after the range is not counted, and the widget says how many are "starting later". **Leavers** reads "Not tracked yet", never 0, until leaving is recorded. Six monthly bars show the Ending headcount for each of the last six Manila months, the current month (counted to today) the strong one. Staff who cannot see the Dashboard Range selector get This month. Its headline says whether headcount grew, shrank or held. Unlike Total Employee, which counts Active and Onboarding Employee records today, it counts by start date.
_Avoid_: Total Employee trend

**Branch Distribution**:
A kind of Widget, owned by Employee Information, that shows how the company's current Employees (Onboarding, Probationary and Regular) split across Branches, from the Branch on each Employee record; its slices add up to Total Employee. Formerly called Department Distribution.

**Workplace**:
A place people work: a POS store or bazaar (mirrored from the POS, read-only in HRMS) or an HRMS-managed site such as the main kitchen or an office. An Employee, an Offer and a job posting each point at one Workplace; the Branch or Location text beside it holds its current name. HRMS owns the Employee's current Workplace, except that a POS reassignment to a store or bazaar moves a linked Cashier there (ADR 0012); the POS owns the list of stores and bazaars. A Workplace is closed, never deleted, and a closed one is not offered in a dropdown. See ADR 0011.

**POS reassignment**:
A staff member assigned to another store or bazaar in the POS. The POS tells HRMS straight away, and HRMS moves the Cashier linked to that POS account to the matching Workplace, with an employment-history entry by POS. Only a Cashier follows the POS; other positions stay where HR put them. Nothing changes when the account is not linked, the Workplace is unknown or closed, or the Employee has left. See ADR 0012.

**Link existing records**:
The panel on the Workplaces screen that attaches a Workplace to records whose Branch or Location was typed as text before Workplaces existed. HR confirms the suggested Workplace, picks another, creates an HRMS site, or skips. It changes neither the text nor the employment history, and it is not a transfer.

**Recent Activity**:
A kind of Widget, owned by Employee Information, that lists the latest employee-record events such as hires, transfers and status changes. It does not draw on other Modules.

**Upcoming Events**:
A Detail Widget fed by more than one Module, shown to Staff who hold Performance or Training, each seeing only the items of the Modules they hold: approved leave and holidays from Performance (its Attendance page), and Upcoming Trainings from Training (title, date and time, a "Training" tag, linked to the Training). Cancelled Trainings are left out. It lists the next 30 days (Manila time), at most 10 items, and shows "Nothing to show yet" when there are none. Performance holders see its holidays and leave; today the Attendance page has the import records only (#635), so those items come from the Company calendar. Unrelated to Upcoming interviews.

**Hiring pipeline**:
A Detail Widget, cross-cutting, shown to a holder of Applications, Interviews or Offers with each line gated by its own Module (Applied and Screening by Applications, Interview by Interviews, Offer and Hired by Offers), that shows how many Applications received in the Dashboard Range have ever reached each Stage (Applied, Screening, Interview, Offer, Hired), each as a percent of all Applications received. Rejected and Withdrawn are not bars. Its headline names how many applicants it takes to get one hire and the Stage where most drop off.

**Needs attention**:
A Detail Widget, cross-cutting, shown to a holder of Applications, Interviews or Offers with each line gated by its own Module (review by Applications, schedule and results by Interviews, offers and documents by Offers), that lists what Staff should act on now, not affected by the Dashboard Range: Applications to review (at New), Interviews to schedule (at Screening with no interview booked), Results to record (interviews that ended with no result), Offers past reply date (Sent Offers whose reply-by date, in Manila, has passed) and Missing documents (Sent or Accepted Offers with a Pre-employment Document Staff requested that is not yet Submitted, counted per Offer). An Offer on a Withdrawn Application, and any Draft or Declined Offer, is never counted in either. Offer acceptance keeps its own definition. Once Probation reviews exist it also shows Probation reviews due (Probation reviews that are available and not yet Evaluated), gated by Performance, so a holder of Performance sees the widget too.

**Applicants by job**:
A Detail Widget, owned by Applications, that ranks the five Job Postings with the most Applications received in the Dashboard Range, each with its count and its percent of all Applications received in the range. Job Postings that are no longer Open are included. Its headline names the Job Posting with the most Applications.

**Upcoming interviews**:
A Detail Widget, owned by Interviews, that lists the next five Interviews still to start in the current Monday-to-Sunday week (Manila time), each with the applicant, the Job Posting and the Interview type. Finished Interviews are left out, and the Dashboard Range does not affect it. Its headline says how many start today and how many more this week. Unrelated to Upcoming Events, which lists leave and holidays.

**Where applicants come from**:
A Detail Widget, owned by Applications, that shows each Source's share of the Applications received in the Dashboard Range and its hire rate, the Applications from that Source that have reached Hired as a percent of those from it. "Unspecified" appears as a row only when it has Applications and never wins a headline. Its headline names the Source with the most Applications and the Source with the highest hire rate, falling back to "Careers page brings the most applicants" when no Application was received.

**Previous employee flag**:
A flag on an Application saying its Applicant may be a former Employee. It is raised in one indexed lookup when the Application is received, by the first and last word of the name after folding case, accents and spacing (ADR-0010), or by hand through "Link a former employee". It is open until HR confirms "same person" or dismisses "not the same person" (permanent for that Application). The badge and banner name the match and show the dates and a same-mobile hint, never how the employment ended. Only after confirmation, and only to Staff holding Employee Information, are the previous status, rehire eligibility and rehire remark shown; the reason for leaving never is. A warning shows only for a person marked not eligible for rehire, and it never blocks anything.

## UI design reference

The Figma file [Bren Raphael's CRM - Orders Prototype](https://www.figma.com/design/76nS6Pw2TXA6fWfUvTmzJ1/Bren-Raphael-s-CRM---Orders-Prototype?node-id=0-1&p=f&t=ZlW5bZYq2Dp1w315-0) is the reference for all UI design in HRMS. Always check it before building or changing any UI.

## HR Report

A branded report of the selected Dashboard Range against the Previous period, with one numbered section per Module the Staff member holds, numbered notes, the **Prepared by** Staff member and their signature. Exported as PDF (signed), Excel or CSV from the Dashboard, only by a few named roles (ADR 0013). Each export is an Audit Event. "Export" alone still means a plain data file such as Export payroll inputs.

**Prepared by**: the Staff member who exports the HR Report. They certify it by signing.

**Saved signature**: the one signature a Staff member chose to keep for next time, held as a Private File and deletable by them.
