import { database, type Database } from "../database";
import { queueAuditedChange } from "../audit";
import { dashboardRange, hiringCardsCsv, hiringCardsFor, type DashboardRange } from "../dashboard";
import { dashboardSummaryFor } from "../dashboard-data";
import { accessFor } from "../portal/access";
import type { Staff } from "../portal/client";
import { buildHrReport } from "./build";
import { mayExportReport } from "./config";
import { reportModulesFor } from "./modules";
import { hrReportXlsx } from "./xlsx";
import type { HrReport } from "./types";

export const REPORT_FORMATS = ["pdf", "xlsx", "csv"] as const;
export type ReportFormat = (typeof REPORT_FORMATS)[number];
const isFormat = (value: unknown): value is ReportFormat => typeof value === "string" && (REPORT_FORMATS as readonly string[]).includes(value);

/** Why a report call was refused. `validation` is a format that is not offered. */
export class HrReportError extends Error {
  constructor(public readonly reason: "denied" | "invalid" | "unavailable" | "validation") {
    super(`HR Report: ${reason}`);
  }
}

export type RangeInput = { range?: string | null; from?: string | null; to?: string | null };

/**
 * The HR Report for the Staff member making this request. It needs a role named in `HR_REPORT_ROLES`, and every call is checked with the Portal. Sections follow
 * the Modules that person holds, so the role only unlocks the export. Any section failing fails the whole export, and the Audit Event (range, format, signed
 * and section count, never a figure or the signature) is queued before the report or file is handed back.
 */
export function hrReportFor(sessionHandle: string | undefined, db: Database = database, now: () => Date = () => new Date()) {
  async function authorise(): Promise<{ staff: Staff; pages: string[] }> {
    const access = await accessFor(sessionHandle).overview();
    if (access.decision !== "allowed") throw new HrReportError(access.decision);
    const holds = access.pages.includes("/dashboard") && reportModulesFor(access.pages).length > 0;
    if (!holds || !mayExportReport(access.staff.role)) throw new HrReportError("denied");
    return { staff: access.staff, pages: access.pages };
  }

  const rangeOf = (input: RangeInput, at: Date): DashboardRange => dashboardRange(input.range ?? undefined, at, { from: input.from, to: input.to });

  async function audit(staff: Staff, range: Pick<DashboardRange, "start" | "end">, sections: number, format: ReportFormat, signed: boolean) {
    await queueAuditedChange(db, {
      module: "Dashboard", action: "hr_report.exported", staff, description: `${staff.name} exported the HR Report.`,
      target: { type: "hr_report", id: `${range.start}/${range.end}`, display_name: "HR Report" },
      metadata: { range_start: range.start, range_end: range.end, format, signed, section_count: sections },
    }, "SELECT 1 AS ok");
  }

  /** Whether this Staff member may export, for the Dashboard to show the button. Never throws for a refusal. */
  async function allowed(): Promise<boolean> {
    try { await authorise(); return true; } catch (error) { if (error instanceof HrReportError) return false; throw error; }
  }

  /** The signed PDF's data: the report, after queueing the Audit Event. The signature itself never reaches the server unless it is saved. */
  async function prepare(input: RangeInput, signed: boolean): Promise<HrReport> {
    const { staff, pages } = await authorise();
    const at = now();
    const report = await buildHrReport({ staff, pages, range: rangeOf(input, at), now: at, db });
    await audit(staff, report.range, report.sections.length, "pdf", signed);
    return report;
  }

  /** The Excel or CSV file for a range, after queueing its Audit Event. The CSV keeps the Dashboard Export's content: the hiring cards. */
  async function download(input: RangeInput, format: unknown): Promise<{ body: Uint8Array | string; type: string; name: string }> {
    const { staff, pages } = await authorise();
    if (!isFormat(format) || format === "pdf") throw new HrReportError("validation");
    const at = now();
    const range = rangeOf(input, at);
    const name = `hr-report_${range.start}_to_${range.end}.${format}`;
    if (format === "csv") {
      // The CSV is the Dashboard Export's content, the hiring cards, so it is one section and needs no other Module's read.
      const body = hiringCardsCsv(hiringCardsFor(pages, await dashboardSummaryFor(pages, range, at, db), range));
      await audit(staff, range, 1, "csv", false);
      return { body, type: "text/csv; charset=utf-8", name };
    }
    const report = await buildHrReport({ staff, pages, range, now: at, db });
    const body = await hrReportXlsx(report);
    await audit(staff, range, report.sections.length, "xlsx", false);
    return { body, type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", name };
  }

  return { allowed, prepare, download, staffKey: async () => { const { staff } = await authorise(); return staff.id ?? staff.username; } };
}
