"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { PortalNoticeError } from "@/lib/portal-access-notice";
import { LOGIN_PATH, NO_ACCESS_PATH } from "@/lib/portal/config";
import { employeePortalNoticeForRequest } from "@/lib/portal/employee-portal-notice";

/** Hides the Portal access banner until the Portal sends a newer notice. Employee status is never touched. */
export async function dismissPortalAccessNotice(employeeId: number): Promise<{ error?: string }> {
  try {
    await (await employeePortalNoticeForRequest()).dismiss(employeeId);
    revalidatePath(`/employee-information/${employeeId}`);
    revalidatePath("/dashboard");
    return {};
  } catch (error) {
    if (!(error instanceof PortalNoticeError)) throw error;
    if (error.reason === "denied") redirect(NO_ACCESS_PATH);
    if (error.reason === "invalid") redirect(LOGIN_PATH);
    return { error: "HRMS could not dismiss this just now. Please try again in a moment." };
  }
}
