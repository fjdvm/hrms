import { cleanText, hasControlCharacters } from "./text";

export const EMAIL_MAX = 254;
export const PHONE_MESSAGE = "Use digits only, with an optional + at the start, and spaces, dashes or brackets between them (7 to 15 digits).";
export const EMAIL_MESSAGE = "Enter a valid email address.";
const EMAIL = /^[^\s@<>()[\],;:"\\]+@[^\s@<>()[\],;:"\\]+\.[^\s@<>()[\],;:"\\]+$/u;
const PHONE_CHARACTERS = /^\+?[0-9][0-9 ()-]*$/;

/** Why an email is refused, or null when it is fine. Checked, never repaired. */
export function emailProblem(value: string): string | null {
  const text = cleanText(value);
  if (!text || text.length > EMAIL_MAX || hasControlCharacters(text) || !EMAIL.test(text)) return EMAIL_MESSAGE;
  return null;
}

/** Why a phone number is refused, or null when it is fine. Only digits belong to it, with a leading + and separators; letters are refused, not stripped. */
export function phoneProblem(value: string): string | null {
  const text = cleanText(value);
  if (!PHONE_CHARACTERS.test(text)) return PHONE_MESSAGE;
  const digits = text.replace(/\D/g, "").length;
  return digits >= 7 && digits <= 15 ? null : PHONE_MESSAGE;
}
