"use server";

import { employeeChoicesForRequest } from "@/lib/portal/employee-choices";

/** The Staff for the "Reports to" dropdown, or null when they could not be loaded (the field then stays a text box). */
export async function staffChoices(): Promise<string[] | null> {
  try { return await (await employeeChoicesForRequest()).staff(); } catch { return null; }
}

/** The barangays of one city or municipality, or null when they could not be loaded. */
export async function barangayChoices(province: string, city: string): Promise<string[] | null> {
  try { return await (await employeeChoicesForRequest()).barangays(String(province), String(city)); } catch { return null; }
}
