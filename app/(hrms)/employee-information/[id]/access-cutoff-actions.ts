"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { AccessCutOffError } from "@/lib/employee-access-cutoff";
import { LOGIN_PATH, NO_ACCESS_PATH } from "@/lib/portal/config";
import { employeeAccessCutoffForRequest } from "@/lib/portal/employee-access-cutoff";

/** Resends the Employee's unconfirmed access cut-off now. The page then shows what the Portal answered. */
export async function retryAccessCutoff(employeeId: number): Promise<{ error?: string; confirmed?: boolean }> {
  try {
    const confirmed = await (await employeeAccessCutoffForRequest()).retryNow(employeeId);
    revalidatePath(`/employee-information/${employeeId}`);
    revalidatePath("/dashboard");
    return { confirmed };
  } catch (error) {
    if (!(error instanceof AccessCutOffError)) throw error;
    if (error.reason === "denied") redirect(NO_ACCESS_PATH);
    if (error.reason === "invalid") redirect(LOGIN_PATH);
    return { error: error.reason === "unavailable" ? "HRMS could not reach the Portal or the database. Please try again in a moment." : "That Employee record no longer exists." };
  }
}
