"use server";

import { redirect } from "next/navigation";
import { HrReportError, type RangeInput } from "@/lib/hr-report/service";
import { SignatureRefused } from "@/lib/hr-report/signature-store";
import { SIGNATURE_REFUSED } from "@/lib/hr-report/signature-terms";
import type { HrReport } from "@/lib/hr-report/types";
import { hrReportForRequest, signatureStoreForRequest } from "@/lib/portal/hr-report";
import { LOGIN_PATH, NO_ACCESS_PATH } from "@/lib/portal/config";
import { UploadRefused } from "@/lib/upload-rejection";

const GENERIC = "The report could not be made. Nothing was exported. Please try again in a moment.";

function fail(error: unknown): string {
  if (error instanceof HrReportError) {
    if (error.reason === "denied") redirect(NO_ACCESS_PATH);
    if (error.reason === "invalid") redirect(LOGIN_PATH);
    return GENERIC;
  }
  if (error instanceof SignatureRefused) return SIGNATURE_REFUSED;
  if (error instanceof UploadRefused) return error.message;
  throw error;
}

/** The report's data for the signed PDF, after its Audit Event is queued. Any section failing fails the whole call. */
export async function prepareHrReport(range: RangeInput, signed: boolean): Promise<{ error?: string; report?: HrReport }> {
  try {
    return { report: await (await hrReportForRequest()).prepare(range, signed) };
  } catch (error) {
    return { error: fail(error) };
  }
}

/** A short-lived address of the Saved signature, or null when there is none. */
export async function savedSignature(): Promise<{ error?: string; url?: string | null }> {
  try {
    return { url: await signatureStoreForRequest().view(await (await hrReportForRequest()).staffKey()) };
  } catch (error) {
    return { error: fail(error) };
  }
}

/** Asks for an address to upload a signature image to; the browser sends the bytes there, then calls `commitSignature`. */
export async function beginSignatureUpload(contentType: string, size: number): Promise<{ error?: string; fileId?: string; uploadUrl?: string }> {
  try {
    await (await hrReportForRequest()).staffKey();
    return await signatureStoreForRequest().begin({ contentType, size });
  } catch (error) {
    return { error: fail(error) };
  }
}

export async function commitSignature(fileId: string): Promise<{ error?: string }> {
  try {
    await signatureStoreForRequest().commit(await (await hrReportForRequest()).staffKey(), fileId);
    return {};
  } catch (error) {
    return { error: fail(error) };
  }
}

export async function deleteSignature(): Promise<{ error?: string }> {
  try {
    await signatureStoreForRequest().remove(await (await hrReportForRequest()).staffKey());
    return {};
  } catch (error) {
    return { error: fail(error) };
  }
}
