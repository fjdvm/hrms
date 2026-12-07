"use server";

import { redirect } from "next/navigation";
import { PayrollExportError, type PayPeriodOption, type PayrollCheck } from "@/lib/payroll-export/service";
import { payrollExportForRequest } from "@/lib/portal/payroll-export";
import { LOGIN_PATH, NO_ACCESS_PATH } from "@/lib/portal/config";

const GENERIC = "HRMS could not read the attendance just now. Nothing was exported. Please try again in a moment.";

function fail(error: unknown): string {
  if (!(error instanceof PayrollExportError)) throw error;
  if (error.reason === "denied") redirect(NO_ACCESS_PATH);
  if (error.reason === "invalid") redirect(LOGIN_PATH);
  return error.reason === "validation" ? "That pay period is not available. Choose another." : GENERIC;
}

/** The pay periods to pick from, read when the dialog opens. */
export async function payPeriodOptions(): Promise<{ error?: string; options?: PayPeriodOption[] }> {
  try {
    return { options: await (await payrollExportForRequest()).options() };
  } catch (error) {
    return { error: fail(error) };
  }
}

/** What the dialog warns about for the chosen pay period. Reads only; nothing is exported or audited. */
export async function checkPayPeriod(periodId: number): Promise<{ error?: string; check?: PayrollCheck }> {
  try {
    return { check: await (await payrollExportForRequest()).check(periodId) };
  } catch (error) {
    return { error: fail(error) };
  }
}
