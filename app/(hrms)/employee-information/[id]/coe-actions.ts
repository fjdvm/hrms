"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { CoeError } from "@/lib/employee-coe";
import type { CoeContent } from "@/lib/coe-terms";
import { LOGIN_PATH, NO_ACCESS_PATH } from "@/lib/portal/config";
import { employeeCoeForRequest } from "@/lib/portal/employee-coe";

const MESSAGES: Record<CoeError["reason"], string> = {
  validation: "Check the details, then try again.",
  "not-found": "That certificate or Employee record no longer exists. Reload the page.",
  unavailable: "HRMS could not reach the Portal, file storage or the database. Please try again in a moment.",
  denied: "", invalid: "",
};

function fail(error: unknown): string {
  if (!(error instanceof CoeError)) throw error;
  if (error.reason === "denied") redirect(NO_ACCESS_PATH);
  if (error.reason === "invalid") redirect(LOGIN_PATH);
  return error.problem ?? MESSAGES[error.reason];
}

const refresh = (employeeId: number) => revalidatePath(`/employee-information/${employeeId}`);

/** Issues a certificate (a new one every time, so this is also "issue again") and emails the secure link. */
export async function issueCertificate(employeeId: number, content: CoeContent): Promise<{ error?: string }> {
  try {
    await (await employeeCoeForRequest()).issue(employeeId, content);
  } catch (error) {
    return { error: fail(error) };
  }
  refresh(employeeId);
  return {};
}

/** A new 7-day link for the same certificate, emailed again. */
export async function resendCertificate(employeeId: number, coeId: number): Promise<{ error?: string }> {
  try {
    await (await employeeCoeForRequest()).resend(employeeId, coeId);
  } catch (error) {
    return { error: fail(error) };
  }
  refresh(employeeId);
  return {};
}
