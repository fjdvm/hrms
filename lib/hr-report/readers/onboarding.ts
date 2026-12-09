import { database, type Database } from "../../database";
import type { DashboardRange } from "../../dashboard";
import { DOCUMENT_COUNT } from "../../offer-documents";
import { metric, emptySection, type ReportSection } from "../types";
import { dayParams, periodParams } from "./params";

/**
 * Employee Onboarding: new hires who started in the range, and the account requests made, accounts created and "No account needed" marks in it, against the
 * previous period; then the Onboarding backlog and the Pre-employment Documents of current new hires, as of the report. An Imported Employee is not a hire.
 */
export async function onboardingSection(range: DashboardRange, now: Date, db: Database = database): Promise<Omit<ReportSection, "id">> {
  const stamps = periodParams(range);
  const days = dayParams(range);
  const today = now.toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
  const [started, account, backlog, documents] = await Promise.all([
    db.query<{ current: number; previous: number }>(
      `SELECT count(*) FILTER (WHERE start_date BETWEEN $1::date AND $2::date)::int AS current, count(*) FILTER (WHERE start_date BETWEEN $3::date AND $4::date)::int AS previous
       FROM public.hrms_employees WHERE imported_at IS NULL AND status <> 'Onboarding'`, days),
    db.query<{ requested: number; prev_requested: number; created: number; prev_created: number; none: number; prev_none: number }>(
      `SELECT (SELECT count(*) FROM public.hrms_account_requests WHERE created_at >= $1 AND created_at < $2)::int AS requested,
              (SELECT count(*) FROM public.hrms_account_requests WHERE created_at >= $3 AND created_at < $4)::int AS prev_requested,
              (SELECT count(*) FROM public.hrms_account_requests WHERE account_created_at >= $1 AND account_created_at < $2)::int AS created,
              (SELECT count(*) FROM public.hrms_account_requests WHERE account_created_at >= $3 AND account_created_at < $4)::int AS prev_created,
              (SELECT count(*) FROM public.hrms_employees WHERE no_account_needed_at >= $1 AND no_account_needed_at < $2)::int AS none,
              (SELECT count(*) FROM public.hrms_employees WHERE no_account_needed_at >= $3 AND no_account_needed_at < $4)::int AS prev_none`, stamps),
    db.query<{ onboarding: number; not_requested: number; requested: number; stuck: number }>(
      `SELECT count(*)::int AS onboarding,
              count(*) FILTER (WHERE e.no_account_needed_at IS NULL AND NOT EXISTS (SELECT 1 FROM public.hrms_account_requests q WHERE q.employee_id = e.id AND q.status IN ('requested','seen','account_created','login_sent')))::int AS not_requested,
              count(*) FILTER (WHERE EXISTS (SELECT 1 FROM public.hrms_account_requests q WHERE q.employee_id = e.id AND q.status IN ('requested','seen')))::int AS requested,
              count(*) FILTER (WHERE e.start_date < $1::date)::int AS stuck
       FROM public.hrms_employees e WHERE e.status = 'Onboarding' AND e.imported_at IS NULL`, [today]),
    db.query<{ submitted: number; requested: number; people: number }>(
      `SELECT count(*) FILTER (WHERE d.status = 'Submitted')::int AS submitted, count(*) FILTER (WHERE d.status = 'Requested')::int AS requested, count(DISTINCT e.id)::int AS people
       FROM public.hrms_employees e LEFT JOIN public.hrms_offer_documents d ON d.offer_id = e.offer_id
       WHERE e.status = 'Onboarding' AND e.imported_at IS NULL`),
  ]);
  const a = account.rows[0];
  const b = backlog.rows[0];
  const d = documents.rows[0];
  const section = emptySection("Employee Onboarding", "Employee Onboarding", "New hires and account setup in this period against the previous period; the tables are as of the report");
  section.metrics = [
    metric("New hires started", started.rows[0].current, started.rows[0].previous),
    metric("Account requests made", a.requested, a.prev_requested, "count", "none"),
    metric("Accounts created", a.created, a.prev_created),
    metric("Marked \"No account needed\"", a.none, a.prev_none, "count", "none"),
  ];
  section.tables = [
    { title: "Onboarding backlog", asOf: true, columns: ["Measure", "Employees"],
      rows: [["Still in Onboarding", b.onboarding], ["No account requested", b.not_requested], ["Account request waiting", b.requested], ["Start date passed, still in Onboarding", b.stuck]] },
    { title: "Pre-employment Documents of current new hires", asOf: true, columns: ["Document status", "Documents"],
      rows: [["Submitted", d.submitted], ["Requested", d.requested], ["Not requested", Math.max(d.people * DOCUMENT_COUNT - d.submitted - d.requested, 0)]] },
  ];
  return section;
}
