"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { EmployeeImportError, type ImportResult, type Opened, type Preview } from "@/lib/employee-import/service";
import { EMPLOYEE_IMPORT_MESSAGES } from "@/lib/employee-import/messages";
import { employeeImportForRequest } from "@/lib/portal/employee-import";
import { LOGIN_PATH, NO_ACCESS_PATH } from "@/lib/portal/config";

const GENERIC = "HRMS could not reach the Portal, file storage or the database. Nothing was imported. Please try again in a moment.";

function fail(error: unknown): string {
  if (!(error instanceof EmployeeImportError)) throw error;
  if (error.reason === "denied") redirect(NO_ACCESS_PATH);
  if (error.reason === "invalid") redirect(LOGIN_PATH);
  if (!error.problem) return GENERIC;
  const missing = error.missing.length ? ` Missing: ${error.missing.join(", ")}.` : "";
  return `${EMPLOYEE_IMPORT_MESSAGES[error.problem]}${missing}`;
}

/** Step 1: an upload address for the file. The browser then PUTs the bytes straight to it (ADR-0003). */
export async function startEmployeeImport(input: { fileName: string; size: number }): Promise<{ error?: string; fileId?: string; uploadUrl?: string }> {
  try {
    return await (await employeeImportForRequest()).start(input);
  } catch (error) {
    return { error: fail(error) };
  }
}

/** Step 2: file-storage's safety check, then the file is read: the preview for the template (or a remembered mapping), else the columns to map. Nothing is created. */
export async function openEmployeeImport(fileId: string): Promise<{ error?: string; opened?: Opened }> {
  try {
    return { opened: await (await employeeImportForRequest()).open(fileId) };
  } catch (error) {
    return { error: fail(error) };
  }
}

/** The preview again through HR's column mapping. Nothing is created. */
export async function previewEmployeeImport(fileId: string, mapping: unknown): Promise<{ error?: string; preview?: Preview }> {
  try {
    return { preview: await (await employeeImportForRequest()).preview(fileId, mapping) };
  } catch (error) {
    return { error: fail(error) };
  }
}

/** Confirm: creates the Employees that pass, then deletes the file. */
export async function confirmEmployeeImport(fileId: string, mapping?: unknown, remember = false): Promise<{ error?: string; result?: ImportResult }> {
  let result: ImportResult;
  try {
    result = await (await employeeImportForRequest()).confirm(fileId, mapping, remember);
  } catch (error) {
    return { error: fail(error) };
  }
  revalidatePath("/employee-information");
  revalidatePath("/dashboard");
  return { result };
}
