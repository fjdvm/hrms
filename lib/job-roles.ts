import { cleanText, matchKey, nameProblem } from "./validators/text";

/** The longest role the Job title accepts; the same limit the Job description drafter uses. */
export const ROLE_MAX = 120;

const ROLE_ERRORS = {
  empty: "Enter a role.",
  "too-long": `Role is too long (${ROLE_MAX} characters at most).`,
  characters: "Role can only contain letters, numbers, spaces and . , ' & ( ) / + -",
  excluded: "That role can't be used for a Job Posting.",
};

/** The company's default roles: always in the Role dropdowns. Other roles are listed only while a published Job Posting uses them. */
export const DEFAULT_ROLES = ["General Manager", "CREOMS Manager", "IMS Manager", "HRMS Manager", "POS Manager", "Staff/Employee", "Cashier", "QA Officer", "Head Cook"];

/** Admin, the CEO and any VP role are never offered as a Job title, whatever the list holds. */
export function isExcludedRole(title: string): boolean {
  const key = matchKey(title);
  if (key === "admin" || key === "administrator") return true;
  return /(^|[^\p{L}\p{N}])(ceo|vp|vice[\s-]*president)([^\p{L}\p{N}]|$)/u.test(key);
}

/** Cleans a typed role and says why it is refused, or returns it ready to save. */
export function checkRole(input: string): { ok: true; role: string } | { ok: false; error: string } {
  const role = cleanText(input);
  const problem = nameProblem(role, ROLE_MAX);
  if (problem) return { ok: false, error: ROLE_ERRORS[problem] };
  if (isExcludedRole(role)) return { ok: false, error: ROLE_ERRORS.excluded };
  return { ok: true, role };
}

/**
 * The dropdown's list: the saved and seeded roles plus the titles already used, cleaned, merged ignoring case and extra spaces
 * (the first spelling wins), with the excluded roles left out, sorted.
 */
export function buildRoleList(...sources: string[][]): string[] {
  const seen = new Map<string, string>();
  for (const title of sources.flat()) {
    const name = cleanText(title);
    if (!name || isExcludedRole(name)) continue;
    const key = matchKey(name);
    if (!seen.has(key)) seen.set(key, name);
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }));
}
