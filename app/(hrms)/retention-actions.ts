"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { HoldError } from "@/lib/retention/holds";
import type { HoldInput, HoldKind } from "@/lib/retention/holds-terms";
import { LOGIN_PATH, NO_ACCESS_PATH } from "@/lib/portal/config";
import { retentionErasureForRequest, retentionHoldsForRequest } from "@/lib/portal/retention";
import { EraseError, type EraseResult } from "@/lib/retention/erase";
import type { EraseInput } from "@/lib/retention/erase-terms";

const MESSAGES: Record<HoldError["reason"], string> = {
  validation: "Check the details, then try again.",
  "not-found": "That record no longer exists.",
  unavailable: "HRMS could not reach the Portal or the database. Please try again in a moment.",
  exists: "This record already has a retention hold. Reload the page to see it.",
  none: "This record has no active hold. Reload the page to see its current state.",
  denied: "", invalid: "",
};

function fail(error: unknown): string {
  if (!(error instanceof HoldError)) throw error;
  if (error.reason === "denied") redirect(NO_ACCESS_PATH);
  if (error.reason === "invalid") redirect(LOGIN_PATH);
  return error.problem ?? MESSAGES[error.reason];
}

const refresh = (kind: HoldKind, subjectId: string) => {
  revalidatePath(kind === "employee" ? `/employee-information/${subjectId}` : `/applicants/${subjectId}`);
  revalidatePath("/dashboard");
};

/** Places a retention hold. The server checks the Module for this kind of record. */
export async function placeRetentionHold(kind: HoldKind, subjectId: string, input: HoldInput): Promise<{ error?: string }> {
  try {
    await (await retentionHoldsForRequest()).place(kind, subjectId, input);
    refresh(kind, subjectId);
    return {};
  } catch (error) {
    return { error: fail(error) };
  }
}

/** Lifts the active hold on a record. */
export async function liftRetentionHold(kind: HoldKind, subjectId: string): Promise<{ error?: string }> {
  try {
    await (await retentionHoldsForRequest()).lift(kind, subjectId);
    refresh(kind, subjectId);
    return {};
  } catch (error) {
    return { error: fail(error) };
  }
}

const ERASE_MESSAGES: Record<EraseError["reason"], string> = {
  validation: "Check the details, then try again.", "not-found": "That record no longer exists.",
  unavailable: "HRMS could not reach the Portal or the database. Please try again in a moment.",
  role: "Only Super Admin, HRMS Manager and Admin can erase personal data.",
  active: "Only a record that has ended can be erased: an Employee who left, or a Rejected or Withdrawn Applicant.",
  held: "This record has a retention hold. Lift the hold first, then erase.",
  "nothing-left": "This record's personal data was already erased.",
  failed: "A file could not be deleted, so nothing was erased. Try again in a moment.",
  denied: "", invalid: "",
};

/** Erases a record's personal data now. The server checks the Module and the role (Super Admin, HRMS Manager or Admin). Cannot be undone. */
export async function eraseRecordNow(kind: HoldKind, subjectId: string, input: EraseInput): Promise<{ error: string } | { result: EraseResult }> {
  try {
    const result = await (await retentionErasureForRequest()).erase(kind, subjectId, input);
    refresh(kind, subjectId);
    return { result };
  } catch (error) {
    if (!(error instanceof EraseError)) throw error;
    if (error.reason === "denied") redirect(NO_ACCESS_PATH);
    if (error.reason === "invalid") redirect(LOGIN_PATH);
    return { error: error.problem ?? ERASE_MESSAGES[error.reason] };
  }
}
