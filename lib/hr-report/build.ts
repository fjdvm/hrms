import { database, type Database } from "../database";
import { hiringCardsFor, type DashboardRange } from "../dashboard";
import { dashboardSummaryFor } from "../dashboard-data";
import type { Staff } from "../portal/client";
import { ATTENTION_PAGES } from "./modules";
import { notesFor } from "./notes";
import { applicationsSection } from "./readers/applications";
import { attendanceSection } from "./readers/attendance";
import { attentionSection } from "./readers/attention";
import { employeesSection } from "./readers/employees";
import { interviewsSection } from "./readers/interviews";
import { jobPostingsSection } from "./readers/job-postings";
import { offersSection } from "./readers/offers";
import { onboardingSection } from "./readers/onboarding";
import { performanceSection } from "./readers/performance";
import { trainingSection } from "./readers/training";
import type { HrReport, ReportSection, ReportTile } from "./types";

type Reader = { page: string; read: (range: DashboardRange, now: Date, db: Database, pages: readonly string[]) => Promise<Omit<ReportSection, "id">> };

/** The sections in the order they print. A Staff member gets one only when the Portal grants its Module. */
const READERS: Reader[] = [
  { page: "/job-postings", read: (r, _n, db) => jobPostingsSection(r, db) },
  { page: "/applicants", read: (r, _n, db) => applicationsSection(r, db) },
  { page: "/interviews", read: (r, n, db) => interviewsSection(r, n, db) },
  { page: "/offers", read: (r, n, db) => offersSection(r, n, db) },
  { page: "/employee-information", read: (r, _n, db) => employeesSection(r, db) },
  { page: "/employee-onboarding", read: (r, n, db) => onboardingSection(r, n, db) },
  { page: "/performance", read: (r, _n, db) => performanceSection(r, db) },
  { page: "/training", read: (r, n, db) => trainingSection(r, n, db) },
  // Attendance is Performance data: its section prints for a holder of the Performance Module, after Training.
  { page: "/performance", read: (r, _n, db) => attendanceSection(r, db) },
];

/** The tiles at the top: the hiring cards this Staff member may see, as the Dashboard shows them. */
async function tilesFor(pages: readonly string[], range: DashboardRange, now: Date, db: Database): Promise<ReportTile[]> {
  const cards = hiringCardsFor(pages, await dashboardSummaryFor(pages, range, now, db), range);
  return cards.map((card) => ({
    label: card.label, figure: card.figure ?? "No data",
    detail: [card.caption, card.comparison?.text].filter(Boolean).join(" · "),
  }));
}

/**
 * The whole report for one Staff member and one Dashboard Range. The permitted Modules' readers run together; if any one fails the whole report fails,
 * because a signed report must never be silently incomplete. Read-only.
 */
export async function buildHrReport(input: { staff: Staff; pages: readonly string[]; range: DashboardRange; now?: Date; db?: Database }): Promise<HrReport> {
  const { staff, pages, range, now = new Date(), db = database } = input;
  const readers = READERS.filter((reader) => pages.includes(reader.page));
  const attention = pages.some((page) => ATTENTION_PAGES.includes(page));
  const [tiles, read, attentionRead] = await Promise.all([
    tilesFor(pages, range, now, db),
    Promise.all(readers.map((reader) => reader.read(range, now, db, pages))),
    attention ? attentionSection(pages, now, db) : Promise.resolve(null),
  ]);
  const sections = [...read, ...(attentionRead ? [attentionRead] : [])].map((section, index): ReportSection => ({ ...section, id: `s${index + 1}` }));
  const includes = [...new Set(sections.map((section) => section.module))];
  return {
    range: { id: range.id, label: range.label, start: range.start, end: range.end, previousStart: range.previous.start, previousEnd: range.previous.end },
    generatedAt: now.toISOString(), preparedBy: staff.name, includes, tiles, sections, notes: notesFor(includes),
  };
}
