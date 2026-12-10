import { database, type Database } from "../database";
import { accessFor } from "../portal/access";
import { ATTENDANCE_MODULE } from "../attendance-page";
import { queueAuditedChange } from "../audit";
import { periodLabel } from "../attendance-format";
import { PeriodError, periodsModule } from "../performance-periods";
import { AUDIT_MODULE } from "../attendance-import/write";
import { coverageWarning } from "./coverage";
import { isPayrollFormat, payrollFile, type PayrollFormat } from "./file";
import { payrollReport } from "./report";

/** Why an export call was refused. `validation` is a period or format that is not one of the offered ones. */
export class PayrollExportError extends Error {
  constructor(public readonly reason: "denied" | "invalid" | "unavailable" | "validation") {
    super(`Payroll export: ${reason}`);
  }
}

export type PayPeriodOption = { id: number; label: string; start: string; end: string };
export type PayrollCheck = { label: string; warning: string | null; employees: number };

/**
 * Export payroll inputs for the Staff member making this request. Only a holder of the Performance Module may use it, checked with the Portal on every
 * call. The pay periods offered are the company Evaluation periods. The file is built on demand from the stored attendance and never stored; the
 * Audit event (period, format and Employee count, never a name or a number) is queued before the file is handed back.
 */
export function payrollExportFor(sessionHandle: string | undefined, db: Database = database) {
  const periods = periodsModule(db);

  async function authorise() {
    const access = await accessFor(sessionHandle).check(ATTENDANCE_MODULE);
    if (access.decision !== "allowed") throw new PayrollExportError(access.decision);
    return access.staff;
  }

  async function report(periodId: unknown) {
    if (typeof periodId !== "number" || !Number.isInteger(periodId)) throw new PayrollExportError("validation");
    try {
      return await payrollReport(db, periods, periodId);
    } catch (error) {
      if (error instanceof PeriodError) throw new PayrollExportError("validation");
      throw error;
    }
  }

  /** The pay periods HR can pick, newest first. */
  async function options(): Promise<PayPeriodOption[]> {
    await authorise();
    return (await periods.listPeriods()).filter((period) => period.kind === "Company")
      .map((period) => ({ id: period.id, label: periodLabel(period.start, period.end, true), start: period.start, end: period.end }));
  }

  /** What the dialog warns about for one pay period; reads only. */
  async function check(periodId: unknown): Promise<PayrollCheck> {
    await authorise();
    const { period, coverage, lines } = await report(periodId);
    return { label: periodLabel(period.start, period.end, true), warning: coverageWarning(period, coverage), employees: lines.length };
  }

  /** The file for one pay period and format, after queueing its Audit event. */
  async function download(periodId: unknown, format: unknown) {
    const staff = await authorise();
    if (!isPayrollFormat(format)) throw new PayrollExportError("validation");
    const { period, lines } = await report(periodId);
    const file = payrollFile(lines, format as PayrollFormat, period);
    await queueAuditedChange(db, {
      module: AUDIT_MODULE, action: "payroll_inputs.exported", staff, description: `${staff.name} exported payroll inputs.`,
      target: { type: "payroll_inputs", id: String(period.id), display_name: "Payroll inputs" },
      metadata: { period: `${period.start}/${period.end}`, format, employee_count: lines.length },
    }, "SELECT 1 AS ok");
    return file;
  }

  return { options, check, download };
}
