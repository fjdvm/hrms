"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { workplacesForRequest } from "@/lib/portal/workplaces";
import { WorkplaceError, type RefreshResult } from "@/lib/workplaces/service";
import { LOGIN_PATH, NO_ACCESS_PATH } from "@/lib/portal/config";

const PATH = "/employee-information/workplaces";
const GENERIC = "HRMS could not save this right now. Please try again in a moment.";

/** A refusal becomes words for the dialog; a lost session or missing Module leaves the page, as everywhere else. */
function fail(error: unknown): string {
  if (!(error instanceof WorkplaceError)) throw error;
  if (error.reason === "denied") redirect(NO_ACCESS_PATH);
  if (error.reason === "invalid") redirect(LOGIN_PATH);
  return error.problem ?? GENERIC;
}

async function run(change: (workplaces: Awaited<ReturnType<typeof workplacesForRequest>>) => Promise<unknown>): Promise<{ error?: string }> {
  try {
    await change(await workplacesForRequest());
  } catch (error) {
    return { error: fail(error) };
  }
  revalidatePath(PATH);
  return {};
}

export async function addWorkplace(name: string) { return run((w) => w.createSite(name)); }
export async function renameWorkplace(id: number, name: string) { return run((w) => w.renameSite(id, name)); }
export async function setWorkplaceActive(id: number, active: boolean) { return run((w) => w.setSiteActive(id, active)); }

/** The open workplaces for a Workplace dropdown, or null when they could not be loaded (the form then keeps the saved value only). */
export async function workplaceChoices(): Promise<string[] | null> {
  try {
    return await (await workplacesForRequest()).choices();
  } catch (error) {
    fail(error);
    return null;
  }
}

/** The open workplaces split for the Branch dropdown: POS stores and bazaars for a POS role, HRMS sites (plus "Custom") for any other role. Null when they could not be loaded. */
export async function workplaceGroups(): Promise<{ pos: string[]; sites: string[] } | null> {
  try {
    return await (await workplacesForRequest()).groups();
  } catch (error) {
    fail(error);
    return null;
  }
}

/** The one read of the POS list when HR opens the screen. It never throws for a POS problem: the answer says what happened. */
export async function refreshWorkplacesFromPos(): Promise<RefreshResult | { ok: false; reason: "failed" }> {
  try {
    const result = await (await workplacesForRequest()).refreshFromPos();
    if (result.ok && result.summary.added + result.summary.renamed + result.summary.closed + result.summary.reopened > 0) revalidatePath(PATH);
    return result;
  } catch (error) {
    fail(error);
    return { ok: false, reason: "failed" };
  }
}

/** HR's choices from the "Link existing records" panel. The records' text is not changed and no employment history is written. */
export async function linkExistingRecords(choices: { key: string; workplaceId?: number; create?: string }[]): Promise<{ error?: string; linked?: { employees: number; offers: number; postings: number } }> {
  try {
    const summary = await (await workplacesForRequest()).linkExisting(choices);
    revalidatePath(PATH);
    return { linked: { employees: summary.employees, offers: summary.offers, postings: summary.postings } };
  } catch (error) {
    return { error: fail(error) };
  }
}
