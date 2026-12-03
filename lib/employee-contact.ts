import { personNameProblem } from "./validators/person-name";

/** An Employee's emergency contact. The three name columns are the source of truth; the old single `name` column is no longer read. */
export type EmergencyContact = { firstName: string | null; middleName: string | null; lastName: string | null; relationship: string | null; mobile: string | null };

export const CONTACT_COLUMNS = { firstName: "first_name", middleName: "middle_name", lastName: "last_name", relationship: "relationship", mobile: "mobile" } as const;
export const CONTACT_NAME_KEYS = ["firstName", "middleName", "lastName"] as const;

export const READ_CONTACT_SQL = `SELECT first_name AS "firstName", middle_name AS "middleName", last_name AS "lastName", relationship, mobile
  FROM public.hrms_employee_emergency_contacts WHERE employee_id = $1`;

/** The full name composed from its parts, for anywhere one name is shown. */
export const composeContactName = (contact: Pick<EmergencyContact, "firstName" | "middleName" | "lastName">) =>
  [contact.firstName, contact.middleName, contact.lastName].map((part) => part?.trim()).filter(Boolean).join(" ");

/**
 * Whether an edit of the emergency contact may be saved, given the contact as stored (null when there is none yet). Every name part must be a valid
 * name (refused, never stripped); First name can never be cleared; a new contact needs First and Last name; a contact whose Last name was never set
 * (one saved as a single name before the split) can be saved without it, but a Last name that is set cannot be cleared.
 */
export function contactEditAllowed(input: Record<string, unknown>, stored: Pick<EmergencyContact, "firstName" | "lastName"> | null): boolean {
  for (const key of CONTACT_NAME_KEYS) {
    const value = input[key];
    if (typeof value === "string" && personNameProblem(value)) return false;
  }
  if (input.firstName === null) return false;
  if (input.lastName === null && stored?.lastName?.trim()) return false;
  if (!stored && (typeof input.firstName !== "string" || typeof input.lastName !== "string")) return false;
  return true;
}
