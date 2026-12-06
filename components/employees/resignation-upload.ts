import { requestResignationFile } from "@/app/(hrms)/employee-information/[id]/resignation-actions";
import type { ResignationFileKind } from "@/lib/employee-resignation";
import { putWithProgress } from "@/lib/loading-bar/upload";

/** Uploads the letter or the proof in the two steps file-storage needs, and returns the file id. Throws an Error with a message for the dialog. */
export async function uploadResignationFile(employeeId: number, purpose: ResignationFileKind, file: File): Promise<string> {
  const requested = await requestResignationFile(employeeId, purpose, { filename: file.name, contentType: file.type, size: file.size });
  if (requested.error || !requested.fileId || !requested.uploadUrl) throw new Error(requested.error ?? "The upload could not start.");
  if (!(await putWithProgress(requested.uploadUrl, file, { contentType: file.type })).ok) throw new Error("The upload did not finish.");
  return requested.fileId;
}

export const manilaToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
