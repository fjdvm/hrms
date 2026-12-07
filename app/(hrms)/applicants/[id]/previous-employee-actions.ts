"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { LOGIN_PATH, NO_ACCESS_PATH } from "@/lib/portal/config";
import { PreviousEmployeeError } from "@/lib/previous-employee";
import { previousEmployeeForRequest } from "@/lib/portal/previous-employee";
import type { FlagDetails, FormerEmployee } from "@/lib/previous-employee-terms";

const MESSAGES: Record<PreviousEmployeeError["reason"], string> = {
  validation: "Check the details, then try again.",
  "not-found": "That match is no longer open. Reload the page to see the current state.",
  unavailable: "HRMS could not reach the Portal or the database. Please try again in a moment.",
  denied: "", invalid: "",
};

function fail(error: unknown): string {
  if (!(error instanceof PreviousEmployeeError)) throw error;
  if (error.reason === "invalid") redirect(LOGIN_PATH);
  return error.reason === "denied" ? "You need access to Employee Information to see this." : MESSAGES[error.reason];
}
const refresh = () => { revalidatePath("/applicants"); };
const refreshProfile = (applicationId: number) => { revalidatePath(`/applicants/${applicationId}`); refresh(); };

/** "This is the same person": the match becomes confirmed. */
export async function confirmPreviousEmployee(applicationId: number, flagId: number): Promise<{ error?: string }> {
  try {
    await (await previousEmployeeForRequest()).confirm(applicationId, flagId);
  } catch (error) {
    return { error: fail(error) };
  }
  refreshProfile(applicationId);
  return {};
}

/** "Not the same person": permanent for this Application. */
export async function dismissPreviousEmployee(applicationId: number, flagId: number): Promise<{ error?: string }> {
  try {
    await (await previousEmployeeForRequest()).dismiss(applicationId, flagId);
  } catch (error) {
    return { error: fail(error) };
  }
  refreshProfile(applicationId);
  return {};
}

/** The confirmed match's status, rehire eligibility and remark; needs Employee Information. */
export async function readPreviousEmployment(applicationId: number): Promise<{ error?: string; details?: FlagDetails }> {
  try {
    return { details: await (await previousEmployeeForRequest()).details(applicationId) };
  } catch (error) {
    if (error instanceof PreviousEmployeeError && error.reason === "denied") return { error: fail(error) };
    return { error: fail(error) };
  }
}

export async function searchFormerEmployees(text: string): Promise<{ error?: string; found?: FormerEmployee[] }> {
  try {
    return { found: await (await previousEmployeeForRequest()).search(text) };
  } catch (error) {
    if (error instanceof PreviousEmployeeError && error.reason === "denied") redirect(NO_ACCESS_PATH);
    return { error: fail(error) };
  }
}

export async function linkFormerEmployee(applicationId: number, employeeId: number): Promise<{ error?: string }> {
  try {
    await (await previousEmployeeForRequest()).link(applicationId, employeeId);
  } catch (error) {
    return { error: fail(error) };
  }
  refreshProfile(applicationId);
  return {};
}
