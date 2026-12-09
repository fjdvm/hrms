import { database, type Database } from "../../database";
import type { DashboardRange } from "../../dashboard";
import { periodsModule } from "../../performance-periods";
import { coverageWarning } from "../../payroll-export/coverage";
import { payrollRangeReport, type PayrollLine } from "../../payroll-export/report";
import { share } from "../figures";
import { metric, emptySection, type ReportSection } from "../types";
import { periodParams } from "./params";

const DEFAULT_GRACE_MINUTES = 10;

type Totals = { present: number; absences: number; lates: number; lateMinutes: number; undertime: number; leave: number; overtime: number; people: number };

function totalsOf(lines: readonly PayrollLine[]): Totals {
  const t: Totals = { present: 0, absences: 0, lates: 0, lateMinutes: 0, undertime: 0, leave: 0, overtime: 0, people: 0 };
  for (const { counts } of lines) {
    if (!counts) continue;
    t.people += 1; t.present += counts.present; t.absences += counts.absences; t.lates += counts.lates;
    t.lateMinutes += counts.lateMinutes; t.undertime += counts.undertimeMinutes; t.leave += counts.approvedLeave; t.overtime += counts.overtimeHours;
  }
  return t;
}

/** Attendance Rate over the covered days: days present of days present plus absences. Null when there are none, so it is "No data", never 0%. */
const rateOf = (t: Pick<Totals, "present" | "absences">) => share(t.present, t.present + t.absences);

/**
 * Attendance: the same counts as Export payroll inputs and the Performance score, added up over all working Employees for the range and for the previous
 * period. Only covered days count: a day after the last import is "no data", never an absence. Per-Employee counts stay in Export payroll inputs.
 */
export async function attendanceSection(range: DashboardRange, db: Database = database): Promise<Omit<ReportSection, "id">> {
  const periods = periodsModule(db);
  const grace = (await db.query<{ grace: number }>(`SELECT grace_minutes AS grace FROM public.hrms_evaluation_periods WHERE kind = 'Company' ORDER BY end_date DESC, id DESC LIMIT 1`)).rows[0]?.grace ?? DEFAULT_GRACE_MINUTES;
  const [current, previous, biometric, imports] = await Promise.all([
    payrollRangeReport(db, periods, { start: range.start, end: range.end, graceMinutes: grace }),
    payrollRangeReport(db, periods, { start: range.previous.start, end: range.previous.end, graceMinutes: grace }),
    db.query<{ working: number; withId: number }>(
      `SELECT count(*)::int AS working, count(biometric_id)::int AS "withId" FROM public.hrms_employees WHERE status IN ('Probationary', 'Regular')`),
    db.query<{ files: number; prev_files: number; rejected: number }>(
      `SELECT count(*) FILTER (WHERE imported_at >= $1 AND imported_at < $2)::int AS files, count(*) FILTER (WHERE imported_at >= $3 AND imported_at < $4)::int AS prev_files,
              coalesce(sum(rejected_rows) FILTER (WHERE imported_at >= $1 AND imported_at < $2), 0)::int AS rejected
       FROM public.hrms_performance_imports`, periodParams(range)),
  ]);
  const c = totalsOf(current.lines);
  const p = totalsOf(previous.lines);
  const section = emptySection("Attendance", "Attendance", "Counts for the days attendance covers, added up over all working Employees");
  const had = c.present + c.absences > 0;
  const hadBefore = p.present + p.absences > 0;
  const m = (label: string, a: number, b: number, kind: "count" | "decimal" = "count", better: "higher" | "lower" | "none" = "none") =>
    metric(label, had ? a : null, hadBefore ? b : null, kind, better);
  section.metrics = [
    metric("Attendance Rate", rateOf(c), rateOf(p), "percent"),
    m("Days present", c.present, p.present, "count", "higher"),
    m("Absences", c.absences, p.absences, "count", "lower"),
    m("Lates", c.lates, p.lates, "count", "lower"),
    m("Late minutes", c.lateMinutes, p.lateMinutes, "count", "lower"),
    m("Undertime minutes", c.undertime, p.undertime, "count", "lower"),
    m("Approved leave days", c.leave, p.leave),
    m("Overtime hours", c.overtime, p.overtime, "decimal"),
    metric("Attendance files imported", imports.rows[0].files, imports.rows[0].prev_files),
  ];
  const branches = new Map<string, Totals>();
  for (const line of current.lines) {
    if (!line.counts) continue;
    const t = branches.get(line.branch) ?? { present: 0, absences: 0, lates: 0, lateMinutes: 0, undertime: 0, leave: 0, overtime: 0, people: 0 };
    t.present += line.counts.present; t.absences += line.counts.absences; t.lates += line.counts.lates;
    branches.set(line.branch, t);
  }
  const b = biometric.rows[0];
  section.tables = [
    { title: "Attendance by Branch", columns: ["Branch", "Attendance Rate", "Days present", "Absences", "Lates"],
      rows: [...branches].filter(([, t]) => t.present + t.absences > 0).sort(([x], [y]) => x.localeCompare(y))
        .map(([name, t]) => [name, `${(rateOf(t) ?? 0).toFixed(1)}%`, t.present, t.absences, t.lates]) },
    { title: "Biometric ID coverage of working Employees", asOf: true, columns: ["Measure", "Employees"], rows: [["With a Biometric ID", b.withId], ["Without a Biometric ID", b.working - b.withId]] },
  ];
  if (imports.rows[0].rejected > 0) section.remarks.push(`${imports.rows[0].rejected} attendance rows were rejected by imports in this period.`);
  const warning = coverageWarning(range, current.coverage);
  if (current.coverage.coveredThrough === null) section.remarks.unshift("No attendance imported for this range.");
  else if (warning) section.remarks.unshift(warning);
  return section;
}
