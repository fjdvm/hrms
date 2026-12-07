"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { AttendanceImportError, type Opened, type Review, type SavedSummary } from "@/lib/attendance-import/service";
import { FILE_MESSAGES } from "@/lib/attendance-import/file-messages";
import { attendanceImportForRequest } from "@/lib/portal/attendance-import";
import { LOGIN_PATH, NO_ACCESS_PATH } from "@/lib/portal/config";

/** Words for a failure that is not one of the file's own problems. */
const GENERIC = "HRMS could not reach the Portal, file storage or the database. Nothing was imported. Please try again in a moment.";

function fail(error: unknown): string {
  if (!(error instanceof AttendanceImportError)) throw error;
  if (error.reason === "denied") redirect(NO_ACCESS_PATH);
  if (error.reason === "invalid") redirect(LOGIN_PATH);
  return error.problem ? FILE_MESSAGES[error.problem] : GENERIC;
}

/** Step 1: an upload address for the scanner's file. The browser then PUTs the bytes straight to it (ADR-0003). */
export async function startAttendanceImport(input: { fileName: string; size: number }): Promise<{ error?: string; fileId?: string; uploadUrl?: string }> {
  try {
    return await (await attendanceImportForRequest()).start(input);
  } catch (error) {
    return { error: fail(error) };
  }
}

/** Step 2: file-storage's safety check, then the file is read and recognised. */
export async function openAttendanceImport(fileId: string): Promise<{ error?: string; opened?: Opened }> {
  try {
    return { opened: await (await attendanceImportForRequest()).open(fileId) };
  } catch (error) {
    return { error: fail(error) };
  }
}

/** The review again with HR's link choices applied. Saves nothing. */
export async function previewAttendanceImport(fileId: string, decisions: unknown, mapping?: unknown): Promise<{ error?: string; review?: Review }> {
  try {
    return { review: await (await attendanceImportForRequest()).preview(fileId, decisions, mapping) };
  } catch (error) {
    return { error: fail(error) };
  }
}

/** Confirm: saves the links, then the rows, then deletes the file. The Attendance page and Performance read the new rows. */
export async function saveAttendanceImport(fileId: string, fileName: string, decisions: unknown, mapping?: unknown, remember = false): Promise<{ error?: string; saved?: SavedSummary }> {
  let saved: SavedSummary;
  try {
    saved = await (await attendanceImportForRequest()).save(fileId, fileName, decisions, mapping, remember);
  } catch (error) {
    return { error: fail(error) };
  }
  revalidatePath("/attendance");
  revalidatePath("/performance");
  return { saved };
}
