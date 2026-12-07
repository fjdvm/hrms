"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { AccountRequestError } from "@/lib/account-requests";
import { BULK_LIMIT_MESSAGE, type BulkInput, type BulkResult } from "@/lib/account-request-bulk";
import type { NoAccountBulkResult } from "@/lib/no-account-bulk";
import { EmployeeError, type AccountRequestStatus } from "@/lib/employees";
import { LOGIN_PATH, NO_ACCESS_PATH } from "@/lib/portal/config";
import type { AccountRequestOptions } from "@/lib/portal/account-requests";
import { employeesForRequest } from "@/lib/portal/employees";

export type FieldProblems = AccountRequestError["problems"];
export type OptionsResult = { ok: true; options: AccountRequestOptions } | { ok: false; error: string };
export type SendResult = { ok: true; reference: string } | { ok: false; error: string; problems: FieldProblems };

const MESSAGES: Record<AccountRequestError["reason"], string> = {
  validation: "Check the highlighted fields and try again.",
  "email-taken": "That work email is already in use.",
  conflict: "This person already has an active account request, or is no longer onboarding.",
  "too-soon": "A reminder was already sent in the last 24 hours.",
  "not-found": "That Employee record no longer exists.",
  unavailable: "HRMS could not reach the Portal. Nothing was sent. Please try again in a moment.",
  denied: "", invalid: "",
};

/** Sends a refused session to sign-in or the no-access page; anything else becomes a message for the dialog. */
function refusal(error: unknown): { reason: AccountRequestError["reason"]; problems: FieldProblems } {
  if (error instanceof AccountRequestError || error instanceof EmployeeError) {
    if (error.reason === "denied") redirect(NO_ACCESS_PATH);
    if (error.reason === "invalid") redirect(LOGIN_PATH);
    return { reason: error.reason as AccountRequestError["reason"], problems: error instanceof AccountRequestError ? error.problems : {} };
  }
  throw error;
}

/** The Portal's Roles and Modules, fetched when the dialog opens. */
export async function loadAccountRequestOptions(): Promise<OptionsResult> {
  try {
    return { ok: true, options: await (await employeesForRequest()).accountRequestOptions() };
  } catch (error) {
    return { ok: false, error: MESSAGES[refusal(error).reason] };
  }
}

export async function sendAccountRequest(employeeId: number, input: { workEmail: string; roleId: string | number; moduleIds: (string | number)[]; neededFrom?: string; note?: string }): Promise<SendResult> {
  try {
    const result = await (await employeesForRequest()).requestAccount(employeeId, input);
    revalidatePath("/employee-onboarding");
    return { ok: true, reference: result.reference };
  } catch (error) {
    const { reason, problems } = refusal(error);
    return { ok: false, error: MESSAGES[reason], problems };
  }
}

export type BulkSendResult = { ok: true; result: BulkResult } | { ok: false; error: string };

/** Sends the picked hires' Account requests at once. Each hire is sent or refused on its own; the result lists every one. */
export async function sendAccountRequests(input: BulkInput): Promise<BulkSendResult> {
  try {
    const result = await (await employeesForRequest()).requestAccounts(input);
    revalidatePath("/employee-onboarding");
    return { ok: true, result };
  } catch (error) {
    const { reason } = refusal(error);
    return { ok: false, error: error instanceof AccountRequestError && error.detail.status === "limit" ? BULK_LIMIT_MESSAGE : MESSAGES[reason] };
  }
}

export type StatusResult = { ok: true; status: AccountRequestStatus } | { ok: false; error: string };

/** The status panel's data, read when the panel opens and again on a live update or the user's refresh. */
export async function loadAccountRequestStatus(employeeId: number, reference?: string): Promise<StatusResult> {
  try {
    return { ok: true, status: await (await employeesForRequest()).accountRequestStatus(employeeId, reference) };
  } catch (error) {
    if (error instanceof EmployeeError) {
      if (error.reason === "denied") redirect(NO_ACCESS_PATH);
      if (error.reason === "invalid") redirect(LOGIN_PATH);
      return { ok: false, error: error.reason === "not-found" ? reference ? "That declined request could not be found." : "This person has no active account request." : "The request could not be loaded. Please try again in a moment." };
    }
    throw error;
  }
}

export type NoAccountResult = { ok: true } | { ok: false; error: string };

const NO_ACCOUNT_MESSAGES: Record<AccountRequestError["reason"], string> = {
  ...MESSAGES,
  conflict: "This person's account state has changed, or they have already started. The list has been refreshed.",
  "not-found": "That Employee record no longer exists.",
};

async function changeNoAccountNeeded(employeeId: number, change: "set" | "undo"): Promise<NoAccountResult> {
  try {
    const employees = await employeesForRequest();
    if (change === "set") await employees.setNoAccountNeeded(employeeId);
    else await employees.undoNoAccountNeeded(employeeId);
    revalidatePath("/employee-onboarding");
    return { ok: true };
  } catch (error) {
    const { reason } = refusal(error);
    // The person's state moved on (started, or a request was sent): show the current list rather than a stale row.
    if (reason === "conflict" || reason === "not-found") revalidatePath("/employee-onboarding");
    return { ok: false, error: NO_ACCOUNT_MESSAGES[reason] };
  }
}

/** Marks an Onboarding person "No account needed" (Admin, Super Admin and HRMS Manager only, enforced by the employees module). */
export async function markNoAccountNeeded(employeeId: number): Promise<NoAccountResult> {
  return changeNoAccountNeeded(employeeId, "set");
}
/** Undoes "No account needed" until the person has started. */
export async function undoNoAccountNeeded(employeeId: number): Promise<NoAccountResult> {
  return changeNoAccountNeeded(employeeId, "undo");
}

export type BulkNoAccountResult = { ok: true; result: NoAccountBulkResult } | { ok: false; error: string };

/** Marks the picked hires "No account needed" with one confirmation. Each hire is marked or refused on its own; the result lists every one. */
export async function markNoAccountNeededMany(employeeIds: number[]): Promise<BulkNoAccountResult> {
  try {
    const result = await (await employeesForRequest()).setNoAccountNeededMany(employeeIds);
    revalidatePath("/employee-onboarding");
    return { ok: true, result };
  } catch (error) {
    const { reason } = refusal(error);
    return { ok: false, error: error instanceof AccountRequestError && error.detail.status === "limit" ? BULK_LIMIT_MESSAGE : NO_ACCOUNT_MESSAGES[reason] };
  }
}

export type RequestActionResult = { ok: true; remindedAt?: string } | { ok: false; error: string; retryAt?: string; status?: string };

/** What a refused Remind or Cancel says. `conflict` carries the request's current status, so the panel can tell "account created" from "no longer open". */
function requestActionMessage(error: AccountRequestError): string {
  switch (error.reason) {
    case "unavailable": return "HRMS could not reach the Portal. Nothing was changed. Please try again in a moment.";
    case "too-soon": return "The admin was reminded recently.";
    case "conflict": return error.detail.status === "account_created" || error.detail.status === "login_sent"
      ? "The account has just been created, so this request can no longer be changed."
      : "This request is no longer open.";
    case "not-found": return "This request no longer exists.";
    default: return "The request could not be updated.";
  }
}

async function actOnRequest(reference: string, act: "remind" | "cancel"): Promise<RequestActionResult> {
  try {
    const employees = await employeesForRequest();
    const done = act === "remind" ? await employees.remindAccountRequest(reference) : await employees.cancelAccountRequest(reference);
    revalidatePath("/employee-onboarding");
    return { ok: true, remindedAt: "remindedAt" in done ? done.remindedAt : undefined };
  } catch (error) {
    if (error instanceof AccountRequestError || error instanceof EmployeeError) {
      if (error.reason === "denied") redirect(NO_ACCESS_PATH);
      if (error.reason === "invalid") redirect(LOGIN_PATH);
    }
    if (!(error instanceof AccountRequestError)) throw error;
    // The request moved on (an account exists, or it is closed): show the current list rather than a stale row.
    if (error.reason === "conflict" || error.reason === "not-found") revalidatePath("/employee-onboarding");
    return { ok: false, error: requestActionMessage(error), retryAt: error.detail.retryAt, status: error.detail.status };
  }
}

/** "Remind admin": nudges the Portal's administrators, once per 24 hours per request. */
export async function remindAdmin(reference: string): Promise<RequestActionResult> {
  return actOnRequest(reference, "remind");
}
/** "Cancel request": withdraws a Requested or Seen request, returning the person to Not requested. */
export async function cancelRequest(reference: string): Promise<RequestActionResult> {
  return actOnRequest(reference, "cancel");
}
