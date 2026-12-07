"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { HoldError } from "@/lib/retention/holds";
import type { HoldInput, HoldKind } from "@/lib/retention/holds-terms";
import { LOGIN_PATH, NO_ACCESS_PATH } from "@/lib/portal/config";
import { retentionHoldsForRequest } from "@/lib/portal/retention";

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
