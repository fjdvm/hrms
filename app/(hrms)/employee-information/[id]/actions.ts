"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { EmployeeError, type EmployeeSection, type FieldProblem, type GovernmentIds } from "@/lib/employees";
import { BIOMETRIC_ID_MESSAGE, BIOMETRIC_ID_TAKEN_MESSAGE } from "@/lib/validators/biometric-id";
import { SHIFT_ORDER_MESSAGE } from "@/lib/employee-edit-form";
import { LOGIN_PATH, NO_ACCESS_PATH } from "@/lib/portal/config";
import { employeesForRequest } from "@/lib/portal/employees";
import { employeeDocumentsForRequest } from "@/lib/portal/employee-documents";
import { replacementFileProblem, type ReplacementFile } from "@/lib/employee-document-terms";
import type { DocumentType } from "@/lib/offer-documents";

export type EditResult<T = undefined> = { ok: true; values?: T } | { ok: false; error: string };

const MESSAGES: Record<EmployeeError["reason"], string> = {
  validation: "Check the highlighted fields and try again.",
  "not-found": "That Employee record no longer exists.",
  unavailable: "HRMS could not reach the Portal or database. Please try again in a moment.",
  denied: "", invalid: "",
};

const PROBLEM_MESSAGES: Record<FieldProblem, string> = {
  "biometric-invalid": BIOMETRIC_ID_MESSAGE,
  "biometric-taken": BIOMETRIC_ID_TAKEN_MESSAGE,
  "shift-incomplete": "Set the Shift start, Shift end and Working days together, or clear all three.",
  "shift-order": SHIFT_ORDER_MESSAGE,
  "shift-days": "Choose at least one Working day.",
  "branch-locked": "A Cashier's branch is set by the POS. Assign the cashier to a store or bazaar in the POS and it updates here.",
  "workplace-invalid": "Choose an open workplace from the list. Closed workplaces and names that are not on the Workplaces page can't be used.",
};

function fail(error: unknown): string {
  if (!(error instanceof EmployeeError)) throw error;
  if (error.problem) return error.problem;
  if (error.detail) return PROBLEM_MESSAGES[error.detail];
  if (error.reason === "denied") redirect(NO_ACCESS_PATH);
  if (error.reason === "invalid") redirect(LOGIN_PATH);
  return MESSAGES[error.reason];
}

export async function saveSection(id: number, section: EmployeeSection | "governmentIds", input: Record<string, unknown>, effectiveDate?: string): Promise<EditResult> {
  try {
    const employees = await employeesForRequest();
    if (section === "governmentIds") await employees.replaceGovernmentIds(id, input as Partial<GovernmentIds>);
    else await employees.editSection(id, section, input, effectiveDate || undefined);
  } catch (error) {
    return { ok: false, error: fail(error) };
  }
  revalidatePath(`/employee-information/${id}`);
  return { ok: true };
}

/** Asked for on click; the server audits every disclosure. */
export async function revealGovernmentIds(id: number, fields?: (keyof GovernmentIds)[]): Promise<EditResult<Partial<GovernmentIds>>> {
  try {
    return { ok: true, values: await (await employeesForRequest()).revealGovernmentIds(id, fields) };
  } catch (error) {
    return { ok: false, error: fail(error) };
  }
}

/** Step 1 of replacing an Employee's document: file-storage's signed address. The browser then PUTs the bytes straight to it (ADR-0003). */
export async function requestDocumentReplacement(employeeId: number, type: DocumentType, file: ReplacementFile): Promise<{ error?: string; fileId?: string; uploadUrl?: string }> {
  const invalid = replacementFileProblem(file);
  if (invalid) return { error: invalid };
  try {
    return await (await employeeDocumentsForRequest()).requestReplacement(employeeId, type, file);
  } catch (error) {
    return { error: fail(error) };
  }
}

/** Step 2: the bytes arrived, so the file becomes current and the one it replaces is kept for Staff. */
export async function confirmDocumentReplacement(employeeId: number, type: DocumentType, fileId: string): Promise<{ error?: string }> {
  try {
    await (await employeeDocumentsForRequest()).confirmReplacement(employeeId, type, fileId);
  } catch (error) {
    return { error: fail(error) };
  }
  revalidatePath(`/employee-information/${employeeId}`);
  return {};
}
