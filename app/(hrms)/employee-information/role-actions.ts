"use server";

import { employeeRolesForRequest } from "@/lib/portal/roles";

/** The Role choices for an Employee's Position dropdown, or null when they could not be loaded (the form then keeps the saved value only). */
export async function positionChoices(): Promise<string[] | null> {
  try {
    return await (await employeeRolesForRequest()).list();
  } catch {
    return null;
  }
}
