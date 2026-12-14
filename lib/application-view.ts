import { addressError, availableFromError, emailError, expectedSalaryError, joinName, mobileDigits, mobileError, namePartError } from "./applicant-input-rules";
import { MANUAL_SOURCES } from "./application-sources";
import type { ApplicationInterview, ApplicationProfile, ApplicationStage, ApplicationTab, InterviewInput, InterviewJobTab, ManualApplicantInput } from "./applications";

export const STAGE_BADGE = {
  New: "info",
  Screening: "warning",
  Interview: "purple",
  Offer: "info",
  Hired: "success",
  Rejected: "destructive",
  Withdrawn: "secondary",
} as const satisfies Record<ApplicationStage, string>;

/** Staff can reject an Application only while it is New, Screening, Interview or Offer. */
export function canReject(stage: ApplicationStage): boolean {
  return !(["Hired", "Rejected", "Withdrawn"] as ApplicationStage[]).includes(stage);
}

/** The forward buttons a Stage offers, in display order. Offer and later offer none: Hired is reached elsewhere. */
export type StageAction = { kind: "move"; label: string; to: ApplicationStage } | { kind: "schedule"; label: string };

export function stageActions(stage: ApplicationStage): StageAction[] {
  switch (stage) {
    case "New": return [{ kind: "move", label: "Move to Screening", to: "Screening" }];
    case "Screening": return [{ kind: "move", label: "Move to Interview", to: "Interview" }];
    case "Interview": return [{ kind: "schedule", label: "Schedule interview" }, { kind: "move", label: "Move to Offer", to: "Offer" }];
    default: return [];
  }
}

/** A missing, malformed or non-positive page in the URL means the first page. */
export function pageFromParam(value: string | undefined): number {
  const page = Number(value);
  return Number.isInteger(page) && page >= 1 && page <= 1_000_000 ? page : 1;
}

/** "132 applicants · 18 new this week". */
export function formatSubtitle(total: number, newThisWeek: number) {
  return `${total} ${total === 1 ? "applicant" : "applicants"} · ${newThisWeek} new this week`;
}

/** The day an Application was received, in Manila time, e.g. "22 Oct 2026". */
export const formatApplied = (appliedAt: Date) =>
  appliedAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Manila" });

/** "Showing 26–50 of 132 applicants"; the range is empty when the page is past the end. */
export function formatRange(page: number, pageSize: number, total: number, rowCount: number) {
  if (total === 0) return "No applicants";
  if (rowCount === 0) return `${total} ${total === 1 ? "applicant" : "applicants"}`;
  const start = (page - 1) * pageSize + 1;
  return `Showing ${start}–${start + rowCount - 1} of ${total} applicants`;
}

export const pageCount = (total: number, pageSize: number) => Math.max(1, Math.ceil(total / pageSize));

export const STAGE_TABS: ApplicationTab[] = ["All", "New", "Screening", "Interview", "Offer", "Hired", "Rejected"];

/** An unknown or missing Stage in the URL means the All tab. */
export const stageFromParam = (value: string | undefined): ApplicationTab => STAGE_TABS.find((tab) => tab === value) ?? "All";

/** Blank search in the URL means no search. */
export const searchFromParam = (value: string | undefined) => value?.trim() || undefined;

/** Blank Job in the URL means all jobs. */
export const jobFromParam = (value: string | undefined) => value?.trim() || undefined;

/** The list URL for a view; defaults are left out so the plain list keeps its plain link. */
export function applicantsHref({ stage, search, job, page }: { stage?: ApplicationTab; search?: string; job?: string; page?: number }) {
  const params = new URLSearchParams();
  if (stage && stage !== "All") params.set("stage", stage);
  if (search) params.set("q", search);
  if (job) params.set("job", job);
  if (page && page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/applicants?${query}` : "/applicants";
}

/** "Showing 132 applicants": everything the current Stage and search match, across pages. */
export const formatShowing = (total: number) => `Showing ${total} ${total === 1 ? "applicant" : "applicants"}`;

/** The CSV download for a view: the same filters as the list, with no page so every match comes back. */
export function exportHref({ stage, search, job }: { stage?: ApplicationTab; search?: string; job?: string }) {
  const params = new URLSearchParams();
  if (stage && stage !== "All") params.set("stage", stage);
  if (search) params.set("q", search);
  if (job) params.set("job", job);
  const query = params.toString();
  return query ? `/api/applications/export?${query}` : "/api/applications/export";
}

/** "applicants-2026-10-22.csv": the day of the export in Manila time. */
export const exportFileName = (now: Date) =>
  `applicants-${now.toLocaleDateString("en-CA", { timeZone: "Asia/Manila" })}.csv`;

export type TrackerStep = { label: string; state: "done" | "current" | "upcoming"; date: string };

const TRACKER_STAGES = ["New", "Screening", "Interview", "Offer", "Hired"] as const;
const TRACKER_LABEL: Record<(typeof TRACKER_STAGES)[number], string> = { New: "Applied", Screening: "Screening", Interview: "Interview", Offer: "Offer", Hired: "Hired" };

const manila = (date: Date, options: Intl.DateTimeFormatOptions) => date.toLocaleString("en-GB", { timeZone: "Asia/Manila", ...options });

/** "30 Oct, 10:00 AM" in Manila time. */
export const dayTime = (date: Date) => `${manila(date, { day: "numeric", month: "short" })}, ${manila(date, { hour: "numeric", minute: "2-digit", hour12: true }).toUpperCase()}`;

/**
 * The five tracker steps. Reached steps are done and the current Stage is marked; later steps are empty with no date.
 * A Rejected or Withdrawn Application has no current step: the steps it reached stay done.
 */
export function trackerSteps(stage: ApplicationStage, stageDates: Partial<Record<ApplicationStage, Date>>): TrackerStep[] {
  const at = TRACKER_STAGES.indexOf(stage as (typeof TRACKER_STAGES)[number]);
  return TRACKER_STAGES.map((step, index) => {
    const reached = at >= 0 ? index <= at : stageDates[step] !== undefined;
    const date = stageDates[step];
    return {
      label: TRACKER_LABEL[step],
      state: !reached ? "upcoming" : index === at && step !== "Hired" ? "current" : "done",
      date: !reached || !date ? "—"
        : step === "Interview" ? dayTime(date)
        : manila(date, { day: "numeric", month: "short" }),
    };
  });
}

/** "₱16,000 / month", or a dash when the Applicant gave none. */
export const formatSalary = (salary: number | null) => salary === null ? "—" : `₱${salary.toLocaleString("en-US")} / month`;

/** "3 Nov 2026" from a date or timestamp string; a dash when missing or unreadable. */
export function formatAvailableFrom(value: string | null) {
  const date = value ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00Z` : value) : null;
  return date && Number.isFinite(date.getTime())
    ? date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: /^\d{4}-\d{2}-\d{2}$/.test(value!) ? "UTC" : "Asia/Manila" })
    : "—";
}

/** "Applied for Branch Cashier · Cainta branch · 20 Oct 2026". */
export const formatAppliedFor = (title: string, location: string, appliedAt: Date) => `Applied for ${title} · ${location} · ${formatApplied(appliedAt)}`;

/** "Facebook", or "Referral · Paolo Garcia" when the referrer is known. */
export const formatSource = (source: string, referredBy: string | null) => source === "Referral" && referredBy?.trim() ? `Referral · ${referredBy.trim()}` : source;

/** A blank detail reads as a dash. */
export const detailOrDash = (value: string | null) => value?.trim() || "—";

/** "312 KB" or "1.2 MB": the size of a submitted file. */
export function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${Number((bytes / (1024 * 1024)).toFixed(1))} MB`;
}

/** "PDF document" or "PNG image": what a submitted file is, for the viewer's File details. */
export function fileTypeLabel(contentType: string) {
  if (contentType === "application/pdf") return "PDF document";
  if (contentType.startsWith("image/")) return `${contentType.slice(6).replace("jpeg", "jpg").toUpperCase()} image`;
  return contentType;
}

/** "28 Oct 2026, 8:05 PM" in Manila time. */
export const formatUploaded = (date: Date) => `${formatApplied(date)}, ${manila(date, { hour: "numeric", minute: "2-digit", hour12: true }).toUpperCase()}`;

export type ActivityEntry = { tone: "purple" | "blue" | "green" | "red"; title: string; detail: string };

/**
 * The timeline, newest first, ending with the application itself. Scheduling an interview from Screening is one
 * stored event that reads as two entries: the interview, then the Stage move it caused.
 */
export function activityEntries({ activity, interviews, jobPostingTitle, appliedAt }: Pick<ApplicationProfile, "activity" | "interviews" | "jobPostingTitle" | "appliedAt">): ActivityEntry[] {
  const day = (date: Date) => manila(date, { day: "numeric", month: "short" });
  const entries = activity.flatMap((event): ActivityEntry[] => {
    const by = `by ${event.actorName}`;
    const interview = interviews.find((item) => item.id === event.interviewId);
    const moved: ActivityEntry = event.toStage === "Rejected"
      ? { tone: "red", title: "Rejected", detail: [day(event.occurredAt), by, event.reason].filter(Boolean).join(" · ") }
      : { tone: "blue", title: `Moved to ${event.toStage}`, detail: `${day(event.occurredAt)} · ${by}` };
    if (event.interviewId === undefined) return [moved];
    if (event.reason) {
      const score = interview?.score == null ? null : `score ${interview.score} / 5`;
      return [{ tone: "green", title: `${interview?.type ?? ""} interview completed`.trim().replace(/^./, (c) => c.toUpperCase()),
        detail: [day(event.occurredAt), interview?.result, score, by].filter(Boolean).join(" · ") }];
    }
    const when = interview ? `${dayTime(interview.startsAt)} at ${interview.location}` : null;
    const scheduled: ActivityEntry = { tone: "purple", title: "Interview scheduled", detail: [day(event.occurredAt), when, by].filter(Boolean).join(" · ") };
    return event.fromStage === event.toStage ? [scheduled] : [scheduled, moved];
  });
  return [...entries, { tone: "purple", title: "Applied", detail: `${day(appliedAt)} · ${jobPostingTitle}` }];
}

/** "10:00 – 10:45 AM"; am/pm is kept on both ends only when the Interview crosses noon. */
const timeRange = (startsAt: Date, endsAt: Date) => {
  const clock = (date: Date) => manila(date, { hour: "numeric", minute: "2-digit", hour12: true }).toUpperCase();
  const [start, end] = [clock(startsAt), clock(endsAt)];
  return `${start.slice(-2) === end.slice(-2) ? start.slice(0, -3) : start} – ${end}`;
};

export type InterviewRow = { date: string; time: string; type: string; interviewer: string; score: string; status: "Scheduled" | "Completed" | "Dropped"; /** Still to be held: it can be rescheduled and given a result. */ live: boolean };

/** One line of the profile's Interviews card: "30 Oct 2026", "10:00 – 10:45 AM", "In person · Cainta branch". Completed once a result is recorded. */
export function interviewRow(interview: ApplicationInterview, stage: ApplicationStage): InterviewRow {
  return {
    date: formatApplied(interview.startsAt),
    time: timeRange(interview.startsAt, interview.endsAt),
    type: interview.type === "Online" ? "Online" : `In person · ${interview.location.split(" · ")[0]}`,
    interviewer: interview.interviewerName,
    score: interview.score === null ? "—" : `${interview.score} / 5`,
    // An Interview with no result whose Application left the Interview Stage is not taking place: off the Calendar, kept here.
    status: interview.result !== null ? "Completed" : stage === "Interview" ? "Scheduled" : "Dropped",
    live: interview.result === null && stage === "Interview",
  };
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** "5 posted jobs · 6 interviews this week · 2 today". */
export const interviewsSubtitle = ({ jobs, interviewsThisWeek, interviewsToday }: { jobs: number; interviewsThisWeek: number; interviewsToday: number }) =>
  `${plural(jobs, "posted job")} · ${plural(interviewsThisWeek, "interview")} this week · ${interviewsToday} today`;

/** "Today, 2:00 PM · Jomar Villanueva", "31 Oct, 2:00 PM · Patricia Lim", or "No upcoming interviews". */
export function nextInterviewLabel(next: Pick<ApplicationInterview, "startsAt" | "interviewerName"> | null, now: Date) {
  if (!next) return "No upcoming interviews";
  const day = (date: Date) => manila(date, { day: "numeric", month: "short" });
  const when = day(next.startsAt) === day(now) ? `Today, ${dayTime(next.startsAt).split(", ")[1]}` : dayTime(next.startsAt);
  return `${when} · ${next.interviewerName}`;
}

export type InterviewJobRowView = { date: string | null; time: string | null; type: string | null; interviewer: string | null; status: "Waiting" | "Scheduled" };

/** One line of a job's Interview list; a row with no Interview reads Waiting with blanks. */
export function interviewJobRow(interview: Pick<ApplicationInterview, "startsAt" | "endsAt" | "type" | "interviewerName"> | null): InterviewJobRowView {
  if (!interview) return { date: null, time: null, type: null, interviewer: null, status: "Waiting" };
  return {
    date: formatApplied(interview.startsAt),
    time: timeRange(interview.startsAt, interview.endsAt),
    type: interview.type, interviewer: interview.interviewerName, status: "Scheduled",
  };
}

/** The job list tab from the URL; anything unknown is All. */
export const interviewTabFromParam = (value: string | undefined): InterviewJobTab => value === "To schedule" || value === "Scheduled" ? value : "All";

/** Labels for scores 1 to 5, in order, as the Interview result dialog words them: "4 / 5 · Strong". */
export const SCORE_LABELS = ["Poor", "Fair", "Good", "Strong", "Outstanding"];

/** A result can be recorded once the interview has started, and only once. */
export const canRecordResult = (interview: ApplicationInterview, now: Date) => interview.result === null && interview.startsAt <= now;

export type ApplicantForm = Partial<Record<"firstName" | "middleName" | "lastName", string>> & Record<"fullName" | "email" | "mobile" | "address" | "jobPostingId" | "expectedSalary" | "availableFrom" | "source" | "referredBy", string>;
export type ApplicantFormErrors = Partial<Record<keyof ApplicantForm, string>>;

/** Reads the Add applicant form; the salary arrives as typed and leaves as a number. A form with First/Middle/Last name parts builds the full name from them. */
export function readApplicantForm(form: ApplicantForm, now = new Date()): { input?: ManualApplicantInput; errors?: ApplicantFormErrors } {
  const errors: ApplicantFormErrors = {};
  const parts = form.firstName !== undefined || form.lastName !== undefined;
  const fullName = parts ? joinName(form.firstName ?? "", form.middleName ?? "", form.lastName ?? "") : form.fullName.trim();
  const [email, mobile, address, salary] = [form.email, form.mobile, form.address, form.expectedSalary].map((value) => value.trim());
  if (parts) {
    const first = namePartError(form.firstName ?? "", "First name");
    const middle = namePartError(form.middleName ?? "", "Middle name", true);
    const last = namePartError(form.lastName ?? "", "Last name");
    if (first) errors.firstName = first;
    if (middle) errors.middleName = middle;
    if (last) errors.lastName = last;
  } else if (!fullName) errors.fullName = "Enter the full name.";
  const emailProblem = emailError(email);
  if (emailProblem) errors.email = emailProblem;
  const mobileProblem = mobileError(mobile);
  if (mobileProblem) errors.mobile = mobileProblem;
  const addressProblem = addressError(address);
  if (addressProblem) errors.address = addressProblem;
  if (!form.jobPostingId) errors.jobPostingId = "Choose a Job Posting.";
  const salaryProblem = expectedSalaryError(salary);
  if (salaryProblem) errors.expectedSalary = salaryProblem;
  const availableProblem = availableFromError(form.availableFrom, now);
  if (availableProblem) errors.availableFrom = availableProblem;
  const source = MANUAL_SOURCES.find((name) => name === form.source);
  const referredBy = form.referredBy.trim();
  if (!source) errors.source = "Choose a source.";
  else if (source === "Referral" && !referredBy) errors.referredBy = "Enter who referred them.";
  if (Object.keys(errors).length > 0 || !source) return { errors };
  return { input: { fullName, email, mobile: mobileDigits(mobile).replace(/^\+63/, "0"), address, jobPostingId: form.jobPostingId, expectedSalary: Number(salary), availableFrom: form.availableFrom, source, ...(source === "Referral" ? { referredBy } : {}) } };
}
