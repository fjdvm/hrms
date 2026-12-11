import { countPendingCutOffs } from "./access-cutoff-read";
import { countActiveNotices } from "./portal-access-notice";
import { countHoldsEnding } from "./retention/holds-read";
import { countClosedWorkplaceUse, countSalesAtOtherBranch } from "./workplaces/attention";
import { readAiConfig } from "./ai/config";
import { readAiBudgetUse } from "./ai/budget-use";
import { database, type Database } from "./database";
import { TAKES_PLACE } from "./interview-booking";
import { formatTrainingTimes } from "./training-terms";
import { employeeCountsSummary, headcountSummary } from "./dashboard-employee-counts";
import { dashboardRange, HIRING_PAGES, manilaToday, manilaWeek, type DashboardRange, type DashboardSummary } from "./dashboard";

/** Open Job Postings, read from the shared database: how many, their openings in total and their distinct locations. */
export async function openJobsSummary(db: Database = database): Promise<NonNullable<DashboardSummary["openJobs"]>> {
  const { rows } = await db.query<{ count: number; openings: number; locations: number }>(
    `SELECT count(*)::int AS count, coalesce(sum(openings), 0)::int AS openings, count(DISTINCT location)::int AS locations
     FROM public.job_postings WHERE status = 'open'`,
  );
  return rows[0];
}

/** Applications received (every one in the shared list, whatever its Stage) in the range and in its Previous period. */
export async function applicantsSummary(range: DashboardRange, db: Database = database): Promise<NonNullable<DashboardSummary["applicants"]>> {
  const { rows } = await db.query<{ current: number; previous: number }>(
    `SELECT count(*) FILTER (WHERE applied_at >= $1 AND applied_at < $2)::int AS current,
            count(*) FILTER (WHERE applied_at >= $3 AND applied_at < $4)::int AS previous
     FROM public.hrms_all_applications`,
    [range.from.toISOString(), range.to.toISOString(), range.previous.from.toISOString(), range.previous.to.toISOString()],
  );
  return rows[0];
}

/** Applications received in the range (counted as in applicantsSummary) per Job Posting, whatever its status: the total and the top five, ties by title. */
export async function applicantsByJobSummary(range: DashboardRange, db: Database = database): Promise<NonNullable<DashboardSummary["applicantsByJob"]>> {
  const params = [range.from.toISOString(), range.to.toISOString()];
  const [top, total] = await Promise.all([
    db.query<{ id: string; title: string; count: number }>(
      `SELECT job_posting_id AS id, min(job_posting_title) AS title, count(*)::int AS count
       FROM public.hrms_all_applications
       WHERE applied_at >= $1 AND applied_at < $2
       GROUP BY job_posting_id
       ORDER BY count DESC, min(job_posting_title), job_posting_id
       LIMIT 5`,
      params,
    ),
    db.query<{ total: number }>(`SELECT count(*)::int AS total FROM public.hrms_all_applications WHERE applied_at >= $1 AND applied_at < $2`, params),
  ]);
  return { total: total.rows[0].total, jobs: top.rows };
}

/**
 * Applications received in the range (counted as in applicantsSummary), and how many of them ever reached each later
 * Stage according to stage history, so one later Rejected still counts. "Applied" has no history row: it is every Application.
 */
export async function hiringPipelineSummary(range: DashboardRange, db: Database = database): Promise<NonNullable<DashboardSummary["hiringPipeline"]>> {
  const reached = (stage: string) =>
    `count(*) FILTER (WHERE EXISTS (SELECT 1 FROM public.hrms_application_stage_history h WHERE h.application_id = a.id AND h.stage = '${stage}'))::int`;
  const { rows } = await db.query<NonNullable<DashboardSummary["hiringPipeline"]>>(
    `SELECT count(*)::int AS applied,
            ${reached("Screening")} AS screening,
            ${reached("Interview")} AS interview,
            ${reached("Offer")} AS offer,
            ${reached("Hired")} AS hired
     FROM public.hrms_all_applications a
     WHERE a.applied_at >= $1 AND a.applied_at < $2`,
    [range.from.toISOString(), range.to.toISOString()],
  );
  return rows[0];
}

/** Applications received in the range (counted as in applicantsSummary) per Source, with how many ever reached Hired. */
export async function applicantSourcesSummary(range: DashboardRange, db: Database = database): Promise<NonNullable<DashboardSummary["applicantSources"]>> {
  const { rows } = await db.query<{ source: NonNullable<DashboardSummary["applicantSources"]>[number]["source"]; count: number; hired: number }>(
    `SELECT a.source,
            count(*)::int AS count,
            count(*) FILTER (WHERE EXISTS (SELECT 1 FROM public.hrms_application_stage_history h WHERE h.application_id = a.id AND h.stage = 'Hired'))::int AS hired
     FROM public.hrms_all_applications a
     WHERE a.applied_at >= $1 AND a.applied_at < $2
     GROUP BY a.source`,
    [range.from.toISOString(), range.to.toISOString()],
  );
  return rows;
}

/**
 * What Staff should act on now: Applications at New (with the oldest one's date), Applications at Interview with no
 * Interview booked (with the Job Posting holding the most), Interviews that ended with no result recorded, Sent Offers
 * past their reply-by date (Manila), and Sent or Accepted Offers with a requested document not yet submitted. A Withdrawn
 * Application's Offer, and any Draft, Declined or Forfeited Offer, is never counted. None of it depends on the Dashboard Range.
 */
export async function needsAttentionSummary(now: Date, db: Database = database): Promise<NonNullable<DashboardSummary["needsAttention"]>> {
  const pending = await countPendingCutOffs(db);
  const suspended = await countActiveNotices(db);
  const holdsEnding = await countHoldsEnding(db, manilaToday(now));
  const closedWorkplaces = await countClosedWorkplaceUse(db);
  const salesElsewhere = await countSalesAtOtherBranch(db, manilaToday(now));
  const aiBudget = await readAiBudgetUse(db, readAiConfig().budget, now);
  const [review, schedule, results, pastReply, missing] = await Promise.all([
    db.query<{ count: number; oldest: string | null }>(
      `SELECT count(*)::int AS count, min(applied_at) AS oldest FROM public.hrms_all_applications WHERE stage = 'New'`,
    ),
    db.query<{ title: string; count: number }>(
      `SELECT min(job_posting_title) AS title, count(*)::int AS count
       FROM public.hrms_all_applications a
       WHERE a.stage = 'Interview'
         AND NOT EXISTS (SELECT 1 FROM public.hrms_application_interviews i WHERE i.application_id = a.id)
       GROUP BY job_posting_id
       ORDER BY count DESC, min(job_posting_title), job_posting_id`,
    ),
    db.query<{ count: number }>(
      `SELECT count(*)::int AS count
       FROM public.hrms_application_interviews i
       JOIN public.hrms_all_applications a ON a.id = i.application_id
       WHERE i.ends_at <= $1 AND i.result IS NULL`,
      [now.toISOString()],
    ),
    db.query<{ count: number; oldest: string | null }>(
      `SELECT count(*)::int AS count, min(o.reply_by)::text AS oldest
       FROM public.hrms_offers o JOIN public.hrms_all_applications a ON a.id = o.application_id
       WHERE o.status = 'Sent' AND a.stage <> 'Withdrawn' AND o.reply_by < $1::date`,
      [manilaToday(now)],
    ),
    db.query<{ count: number }>(
      `SELECT count(*)::int AS count
       FROM public.hrms_offers o JOIN public.hrms_all_applications a ON a.id = o.application_id
       WHERE o.status IN ('Sent', 'Accepted') AND a.stage <> 'Withdrawn' AND o.forfeited_at IS NULL
         AND EXISTS (SELECT 1 FROM public.hrms_offer_documents d WHERE d.offer_id = o.id AND d.status = 'Requested')`,
    ),
  ]);
  return {
    toReview: { count: review.rows[0].count, oldestAppliedAt: review.rows[0].oldest === null ? null : new Date(review.rows[0].oldest).toISOString() },
    toSchedule: {
      count: schedule.rows.reduce((sum, row) => sum + row.count, 0),
      topJob: schedule.rows[0] ?? null,
    },
    resultsToRecord: results.rows[0].count,
    offersPastReply: { count: pastReply.rows[0].count, oldestReplyBy: pastReply.rows[0].oldest },
    missingDocuments: missing.rows[0].count,
    ...(pending > 0 ? { accessPending: pending } : {}),
    ...(suspended > 0 ? { portalSuspended: suspended } : {}),
    ...(holdsEnding.employee + holdsEnding.applicant > 0 ? { holdsEnding } : {}),
    ...(closedWorkplaces.employees + closedWorkplaces.offers + closedWorkplaces.postings > 0 ? { closedWorkplaces } : {}),
    ...(salesElsewhere > 0 ? { salesElsewhere } : {}),
    ...(aiBudget ? { aiBudget } : {}),
  };
}

/**
 * Interviews starting this Manila week, finished ones included, and the ones starting today. The only place that
 * reads interviews for the Dashboard: change it when real interview data lands somewhere else.
 */
export async function interviewsSummary(now: Date, db: Database = database): Promise<NonNullable<DashboardSummary["interviews"]>> {
  const { week, today } = manilaWeek(now);
  const { rows } = await db.query<{ this_week: number; today: number }>(
    `SELECT count(*) FILTER (WHERE starts_at >= $1 AND starts_at < $2)::int AS this_week,
            count(*) FILTER (WHERE starts_at >= $3 AND starts_at < $4)::int AS today
     FROM public.hrms_application_interviews i JOIN public.hrms_all_applications a ON a.id = i.application_id
     WHERE ${TAKES_PLACE}`,
    [week.from.toISOString(), week.to.toISOString(), today.from.toISOString(), today.to.toISOString()],
  );
  return { thisWeek: rows[0].this_week, today: rows[0].today };
}

/** Interviews still to start this Manila week (after now, before next Monday), with the applicant and Job Posting each belongs to. */
export async function upcomingInterviewsSummary(now: Date, db: Database = database): Promise<NonNullable<DashboardSummary["upcomingInterviews"]>> {
  const { week } = manilaWeek(now);
  const { rows } = await db.query<{ id: number; applicant_name: string; job_posting_title: string; type: "Online" | "In person"; starts_at: string }>(
    `SELECT i.id::int AS id, a.applicant_name, a.job_posting_title, i.type, i.starts_at
     FROM public.hrms_application_interviews i
     JOIN public.hrms_all_applications a ON a.id = i.application_id
     WHERE i.starts_at > $1 AND i.starts_at < $2 AND ${TAKES_PLACE}
     ORDER BY i.starts_at, i.id`,
    [now.toISOString(), week.to.toISOString()],
  );
  return rows.map((r) => ({ id: r.id, applicantName: r.applicant_name, jobPostingTitle: r.job_posting_title, type: r.type, startsAt: new Date(r.starts_at).toISOString() }));
}

/**
 * Trainings still to come, for Upcoming Events: today and the next 30 days (Manila time), Cancelled ones left out. Each
 * carries its time, Mode and trainer and a link to the Training. The Widget keeps its own limit and window.
 */
export async function upcomingTrainingsSummary(now: Date, db: Database = database): Promise<NonNullable<DashboardSummary["upcomingEvents"]>> {
  const { rows } = await db.query<{ id: number; title: string; trainer: string; date: string; startTime: string; endTime: string; mode: string }>(
    `SELECT id, title, trainer, training_date::text AS date, to_char(start_time, 'HH24:MI') AS "startTime", to_char(end_time, 'HH24:MI') AS "endTime", mode
     FROM public.hrms_trainings
     WHERE cancelled_at IS NULL AND training_date >= $1::date AND training_date <= $1::date + 30
     ORDER BY training_date, start_time, id LIMIT 50`,
    [manilaToday(now)],
  );
  return rows.map((r) => ({
    kind: "training" as const, id: `training:${r.id}`, title: r.title, date: r.date, startTime: r.startTime,
    description: `${formatTrainingTimes(r.startTime, r.endTime)} · ${r.mode} · ${r.trainer}`, link: `/training/${r.id}`,
  }));
}

/**
 * Decided offers by decision date, in the range and in its Previous period. An Application that reached Offer is
 * decided once it reaches Hired (accepted) or Rejected (not accepted) at or after that; the first such Stage is
 * its decision. Offers still waiting are in neither number.
 */
export async function offersSummary(range: DashboardRange, db: Database = database): Promise<NonNullable<DashboardSummary["offers"]>> {
  const { rows } = await db.query<{ cur_accepted: number; cur_decided: number; prev_accepted: number; prev_decided: number }>(
    `WITH decisions AS (
       SELECT DISTINCT ON (o.application_id) h.stage = 'Hired' AS accepted, h.reached_at AS decided_at
       FROM public.hrms_application_stage_history o
       JOIN public.hrms_application_stage_history h
         ON h.application_id = o.application_id AND h.stage IN ('Hired', 'Rejected') AND h.reached_at >= o.reached_at
       WHERE o.stage = 'Offer'
       ORDER BY o.application_id, h.reached_at
     )
     SELECT count(*) FILTER (WHERE accepted AND decided_at >= $1 AND decided_at < $2)::int AS cur_accepted,
            count(*) FILTER (WHERE decided_at >= $1 AND decided_at < $2)::int AS cur_decided,
            count(*) FILTER (WHERE accepted AND decided_at >= $3 AND decided_at < $4)::int AS prev_accepted,
            count(*) FILTER (WHERE decided_at >= $3 AND decided_at < $4)::int AS prev_decided
     FROM decisions`,
    [range.from.toISOString(), range.to.toISOString(), range.previous.from.toISOString(), range.previous.to.toISOString()],
  );
  const r = rows[0];
  return {
    current: { accepted: r.cur_accepted, decided: r.cur_decided },
    previous: { accepted: r.prev_accepted, decided: r.prev_decided },
  };
}

/** Applications Hired in the range and in its Previous period, with the mean whole Manila days from applying to being Hired. */
export async function timeToHireSummary(range: DashboardRange, db: Database = database): Promise<NonNullable<DashboardSummary["timeToHire"]>> {
  const { rows } = await db.query<{ cur_hires: number; cur_days: number | null; prev_hires: number; prev_days: number | null }>(
    `WITH hires AS (
       SELECT h.reached_at,
              greatest((h.reached_at AT TIME ZONE 'Asia/Manila')::date - (a.applied_at AT TIME ZONE 'Asia/Manila')::date, 0) AS days
       FROM public.hrms_application_stage_history h
       JOIN public.hrms_all_applications a ON a.id = h.application_id
       WHERE h.stage = 'Hired'
     )
     SELECT count(*) FILTER (WHERE reached_at >= $1 AND reached_at < $2)::int AS cur_hires,
            (avg(days) FILTER (WHERE reached_at >= $1 AND reached_at < $2))::float8 AS cur_days,
            count(*) FILTER (WHERE reached_at >= $3 AND reached_at < $4)::int AS prev_hires,
            (avg(days) FILTER (WHERE reached_at >= $3 AND reached_at < $4))::float8 AS prev_days
     FROM hires`,
    [range.from.toISOString(), range.to.toISOString(), range.previous.from.toISOString(), range.previous.to.toISOString()],
  );
  const r = rows[0];
  return {
    current: { hires: r.cur_hires, averageDays: r.cur_days },
    previous: { hires: r.prev_hires, averageDays: r.prev_days },
  };
}

/** Employee events only; government IDs and pay never enter the Dashboard feed. */
export async function employeeRecentActivity(db: Database = database): Promise<NonNullable<DashboardSummary["recentActivity"]>> {
  const { rows } = await db.query<NonNullable<DashboardSummary["recentActivity"]>[number]>(`
    SELECT 'hire:' || e.id AS id,'hire' AS kind,e.full_name AS "employeeName",'Hired' AS title,
      e.position || ' · ' || e.branch AS description,e.created_at::text AS at FROM public.hrms_employees e
      WHERE e.imported_at IS NULL
    UNION ALL
    SELECT 'status:' || a.id,'status-change',e.full_name,'Status changed',
      COALESCE(a.old_value #>> '{}','') || ' → ' || COALESCE(a.new_value #>> '{}',''),a.occurred_at::text
      FROM public.hrms_employee_audit a JOIN public.hrms_employees e ON e.id=a.employee_id
      WHERE a.kind='status' AND a.field='status'
    ORDER BY at DESC,id DESC LIMIT 20`);
  return rows;
}

/** Whether the Dashboard Range selector shows: any hiring Module draws a range-dependent card or Widget. */
export const hasRangeSelector = (permittedPages: readonly string[]) => HIRING_PAGES.some((page) => permittedPages.includes(page));

/** Headcount Trend follows the selected range for Staff who can see the selector, and is This month for everyone else. */
function headcountPeriod(permittedPages: readonly string[], range: DashboardRange, now: Date) {
  const { start, end, phrase } = hasRangeSelector(permittedPages) ? range : dashboardRange("this-month", now);
  return { start, end, phrase };
}

/**
 * The summary data for the Modules a Staff member holds; a Module they do not hold is never read. Hiring pipeline and
 * Needs attention are read for a holder of any hiring Module (the layout shows each line only to its own Module), and
 * Average time to hire for a holder of Applications or Offers.
 */
export async function dashboardSummaryFor(
  permittedPages: readonly string[],
  range: DashboardRange,
  now: Date = new Date(),
  db: Database = database,
): Promise<DashboardSummary> {
  const holds = (...pages: string[]) => pages.some((page) => permittedPages.includes(page));
  const when = <T>(allowed: boolean, read: () => Promise<T>): Promise<T | undefined> => (allowed ? read() : Promise.resolve(undefined));
  const [openJobs, applicants, hiringPipeline, needsAttention, applicantSources, applicantsByJob, interviews, upcomingInterviews, offers, recentActivity, employeeCounts, headcount, upcomingEvents] = await Promise.all([
    when(holds("/job-postings"), () => openJobsSummary(db)),
    when(holds("/applicants"), () => applicantsSummary(range, db)),
    when(holds("/applicants", "/interviews", "/offers"), () => hiringPipelineSummary(range, db)),
    when(holds("/applicants", "/interviews", "/offers", "/employee-information"), () => needsAttentionSummary(now, db)),
    when(holds("/applicants"), () => applicantSourcesSummary(range, db)),
    when(holds("/applicants"), () => applicantsByJobSummary(range, db)),
    when(holds("/interviews"), () => interviewsSummary(now, db)),
    when(holds("/interviews"), () => upcomingInterviewsSummary(now, db)),
    when(holds("/offers"), () => offersSummary(range, db)),
    // Average time to hire is hidden from the Dashboard, so timeToHireSummary is not read here.
    when(holds("/employee-information"), () => employeeRecentActivity(db)),
    when(holds("/employee-information"), () => employeeCountsSummary(db)),
    when(holds("/employee-information"), () => headcountSummary(headcountPeriod(permittedPages, range, now), now, db)),
    // Upcoming Events: Trainings only for a holder of Training; holidays and leave will come from Performance, which has no data here yet.
    when(holds("/training"), () => upcomingTrainingsSummary(now, db)),
  ]);
  const read = { openJobs, applicants, hiringPipeline, needsAttention, applicantSources, applicantsByJob, interviews, upcomingInterviews, offers, recentActivity, employeeCounts, headcount, upcomingEvents };
  return Object.fromEntries(Object.entries(read).filter(([, value]) => value !== undefined)) as DashboardSummary;
}
