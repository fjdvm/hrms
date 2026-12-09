/** The job titles that work in a POS branch. A posting for one of them is placed at a POS store or bazaar; any other role's Location is free text. */
export const POS_ROLES = ["Cashier", "POS Manager", "General Manager"] as const;

const key = (title: string) => title.trim().replace(/\s+/g, " ").toLowerCase();
const posKeys = new Set(POS_ROLES.map(key));

/** Whether a job title is a POS role, ignoring case and extra spaces. */
export function isPosRole(title: string | null | undefined): boolean {
  return Boolean(title) && posKeys.has(key(title!));
}

/** Whether a job title is Cashier. A Cashier's workplace follows the POS (ADR 0012), so HR does not set it by hand. */
export const isCashier = (title: string | null | undefined): boolean => Boolean(title) && key(title!) === "cashier";
