"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { StartDateError } from "@/lib/employee-start-date";
import { LOGIN_PATH, NO_ACCESS_PATH } from "@/lib/portal/config";
import { employeeStartDateForRequest } from "@/lib/portal/employee-start-date";
import type { ReplacementFile } from "@/lib/employee-document-terms";
import type { StartDateChangeInput, StartDateHistoryEntry } from "@/lib/start-date-change";

const MESSAGES: Record<StartDateError["reason"], string> = {
  validation: "Check the new date and remark, then try again.",
  "not-found": "That Employee record no longer exists.",
  unavailable: "HRMS could not reach the Portal, file storage or the database. Please try again in a moment.",
  locked: "The start date can only be changed while the Employee is Onboarding. Reload the page to see their current status.",
  stale: "The start date changed since this dialog opened. Close it and reopen it to see the current date.",
  proof: "The proof file is no longer available. Attach it again.",
  denied: "", invalid: "",
};

function fail(error: unknown): string {
  if (!(error instanceof StartDateError)) throw error;
  if (error.reason === "denied") redirect(NO_ACCESS_PATH);
  if (error.reason === "invalid") redirect(LOGIN_PATH);
  return error.problem ?? MESSAGES[error.reason];
}

/** Step 1 of attaching a proof: file-storage's signed address. The browser then PUTs the bytes straight to it (ADR-0003). */
export async function requestStartDateProof(employeeId: number, file: ReplacementFile): Promise<{ error?: string; fileId?: string; uploadUrl?: string }> {
  try {
    return await (await employeeStartDateForRequest()).requestProof(employeeId, file);
  } catch (error) {
    return { error: fail(error) };
  }
}

/** Changes the start date, with its remark, optional proof and optional email. */
export async function submitStartDateChange(employeeId: number, input: StartDateChangeInput): Promise<{ error?: string }> {
  try {
    await (await employeeStartDateForRequest()).change(employeeId, input);
  } catch (error) {
    return { error: fail(error) };
  }
  revalidatePath(`/employee-information/${employeeId}`);
  revalidatePath("/employee-onboarding");
  return {};
}

/** The Start date history, loaded when its dialog opens. */
export async function loadStartDateHistory(employeeId: number): Promise<{ error?: string; entries?: StartDateHistoryEntry[] }> {
  try {
    return { entries: await (await employeeStartDateForRequest()).history(employeeId) };
  } catch (error) {
    return { error: fail(error) };
  }
}
