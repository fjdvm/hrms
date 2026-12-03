import { OfferError } from "./offers";

/** The emergency contact as an Applicant's "Your details" answers keep it. */
export type StoredContact = { firstName: string | null; middleName: string | null; lastName: string | null; relationship: string | null; mobile: string | null };
/** What the Careers site reads: the three names and the same name composed, so the earlier site keeps working. */
export type ContactAnswer = StoredContact & { name: string | null };

const NAME_MAX = 200;
const OTHER_MAX = 100;
const NAME_KEYS = ["firstName", "middleName", "lastName"] as const;

function optionalText(value: unknown, max: number): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || value.trim().length > max) throw new OfferError("validation");
  return value.trim() || null;
}

const compose = (contact: Pick<StoredContact, typeof NAME_KEYS[number]>) =>
  NAME_KEYS.map(key => contact[key]).filter(Boolean).join(" ") || null;

/** New answers win: when any of the three names is sent they are the answer and `name` is ignored; `name` alone becomes the First name. */
export function validateContact(contact: Record<string, unknown>): StoredContact {
  const relationship = optionalText(contact.relationship, OTHER_MAX), mobile = optionalText(contact.mobile, OTHER_MAX);
  const legacy = optionalText(contact.name, NAME_MAX);
  const sent = NAME_KEYS.map(key => optionalText(contact[key], NAME_MAX));
  if (NAME_KEYS.every(key => contact[key] === undefined)) return { firstName: legacy, middleName: null, lastName: null, relationship, mobile };
  return { firstName: sent[0], middleName: sent[1], lastName: sent[2], relationship, mobile };
}

/** A stored answer that only has `name` reads as the First name; nothing stored is rewritten. */
export function readContact(stored: Partial<StoredContact & { name: string | null }> | null | undefined): ContactAnswer {
  const hasNames = NAME_KEYS.some(key => stored?.[key] != null);
  const names = hasNames
    ? { firstName: stored?.firstName ?? null, middleName: stored?.middleName ?? null, lastName: stored?.lastName ?? null }
    : { firstName: stored?.name ?? null, middleName: null, lastName: null };
  return { ...names, name: compose(names), relationship: stored?.relationship ?? null, mobile: stored?.mobile ?? null };
}
