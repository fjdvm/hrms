"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { ResignationError, type ResignationFileKind } from "@/lib/employee-resignation";
import { LOGIN_PATH, NO_ACCESS_PATH } from "@/lib/portal/config";
import { employeeResignationForRequest } from "@/lib/portal/employee-resignation";
import type { ReplacementFile } from "@/lib/employee-document-terms";
import type { CancelResignationInput, ChangeLastDayInput, RecordResignationInput } from "@/lib/resignation-terms";

const MESSAGES: Record<ResignationError["reason"], string> = {
  validation: "Check the details, then try again.",
  "not-found": "That Employee record no longer exists.",
  unavailable: "HRMS could not reach the Portal, file storage or the database. Please try again in a moment.",
  locked: "Only a Probationary or Regular Employee can resign. Reload the page to see their current status.",
  exists: "This Employee already has an active resignation. Reload the page to see it.",
  none: "This Employee has no active resignation. Reload the page to see their current state.",
  stale: "The last working day changed since this dialog opened. Close it and reopen it to see the current date.",
  proof: "The file is no longer available. Attach it again.",
  denied: "", invalid: "",
};

function fail(error: unknown): string {
  if (!(error instanceof ResignationError)) throw error;
  if (error.reason === "denied") redirect(NO_ACCESS_PATH);
  if (error.reason === "invalid") redirect(LOGIN_PATH);
  return error.problem ?? MESSAGES[error.reason];
}

const refresh = (employeeId: number) => { revalidatePath(`/employee-information/${employeeId}`); revalidatePath("/employee-information"); };

/** Step 1 of attaching the letter or the proof: file-storage's signed address. The browser then PUTs the bytes straight to it (ADR-0003). */
export async function requestResignationFile(employeeId: number, purpose: ResignationFileKind, file: ReplacementFile): Promise<{ error?: string; fileId?: string; uploadUrl?: string }> {
  try {
    return await (await employeeResignationForRequest()).requestFile(employeeId, purpose, file);
  } catch (error) {
    return { error: fail(error) };
  }
}

export async function submitResignation(employeeId: number, input: RecordResignationInput): Promise<{ error?: string }> {
  try {
    await (await employeeResignationForRequest()).record(employeeId, input);
  } catch (error) {
    return { error: fail(error) };
  }
  refresh(employeeId);
  return {};
}

export async function submitLastDayChange(employeeId: number, input: ChangeLastDayInput): Promise<{ error?: string }> {
  try {
    await (await employeeResignationForRequest()).changeLastDay(employeeId, input);
  } catch (error) {
    return { error: fail(error) };
  }
  refresh(employeeId);
  return {};
}

export async function submitCancellation(employeeId: number, input: CancelResignationInput): Promise<{ error?: string }> {
  try {
    await (await employeeResignationForRequest()).cancel(employeeId, input);
  } catch (error) {
    return { error: fail(error) };
  }
  refresh(employeeId);
  return {};
}
