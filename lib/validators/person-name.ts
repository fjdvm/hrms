import { cleanText } from "./text";

/** A person's name part (first, middle or last): letters, spaces, apostrophes, hyphens and periods, starting with a letter. */
const PERSON_NAME = /^[\p{L}\p{M}][\p{L}\p{M} .'’-]*$/u;
export const PERSON_NAME_MAX = 100;
export const PERSON_NAME_MESSAGE = "Use letters, spaces, apostrophes, hyphens and periods only.";

export type PersonNameProblem = "too-long" | "characters";

/** Why a name part is refused, or null when it is fine. Blank is not judged here (whether it is required is the caller's rule). The text is checked, never stripped. */
export function personNameProblem(value: string): PersonNameProblem | null {
  const cleaned = cleanText(value);
  if (!cleaned) return null;
  if (cleaned.length > PERSON_NAME_MAX) return "too-long";
  return PERSON_NAME.test(cleaned) ? null : "characters";
}
