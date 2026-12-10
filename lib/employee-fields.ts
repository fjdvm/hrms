import places from "./data/philippine-places.json";
import { EMPLOYMENT_TYPES } from "./offer-terms";

export { EMPLOYMENT_TYPES };

/** Client-safe value lists shared by the Employee forms, list and server validation. */

/** Onboarding until activation; then Probationary or Regular; Resigned, Terminated or AWOL once the person has left. */
export const EMPLOYEE_STATUSES = ["Onboarding", "Probationary", "Regular", "Resigned", "Terminated", "AWOL"] as const;
export type EmployeeStatus = (typeof EMPLOYEE_STATUSES)[number];
/** Started and still employed: on Performance rosters and offered for POS links. */
export const WORKING_STATUSES = ["Probationary", "Regular"] as const;
export const isWorking = (status: string) => (WORKING_STATUSES as readonly string[]).includes(status);
/** Everyone still with the company, started or not: what the Dashboard counts. */
export const CURRENT_STATUSES = ["Onboarding", ...WORKING_STATUSES] as const;
/** The statuses Staff may set by hand. Onboarding is entered at hire and left only by activation. */
export const EDITABLE_EMPLOYEE_STATUSES: readonly EmployeeStatus[] = EMPLOYEE_STATUSES.filter((s) => s !== "Onboarding");

/** What the Employee profile offers for Sex and Civil status. A value saved before these lists existed stays selectable until it is changed. */
export const SEXES = ["Male", "Female"] as const;
export const CIVIL_STATUSES = ["Single", "Married", "Widowed", "Separated", "Divorced"] as const;

export const RELATIONSHIPS = ["Spouse", "Partner", "Parent", "Child", "Sibling", "Grandparent", "Relative", "Guardian", "Friend", "Other"] as const;

/** Province (or region, for independent cities) → its cities and municipalities. See lib/data/README.md. */
export const PHILIPPINE_PLACES: Record<string, string[]> = places;
export const PROVINCES = Object.keys(PHILIPPINE_PLACES);
export const isPlace = (province: string, city: string) => PHILIPPINE_PLACES[province]?.includes(city) ?? false;

export type AddressParts = { street: string | null; barangay: string | null; city: string | null; province: string | null; zip: string | null };
/** "12 Rizal St., Brgy. San Isidro, Cainta, Rizal 1900", leaving out parts that are empty. Null when every part is. */
export function composeAddress({ street, barangay, city, province, zip }: AddressParts): string | null {
  const place = [city, province].filter(Boolean).join(", ");
  const parts = [street, barangay && `Brgy. ${barangay.replace(/^(brgy\.?|barangay)\s+/i, "")}`, [place, zip].filter(Boolean).join(" ")].filter(Boolean);
  return parts.length ? parts.join(", ") : null;
}
