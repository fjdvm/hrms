/** The wording and shapes of the previous employee flag that need no database. */
export type FlagState = "open" | "confirmed";
export type FlagSource = "name" | "manual";

/** What the badge and banner show: who the match is and the dates. Never how the employment ended (status, eligibility, reason). */
export type FlagSummary = {
  id: number; state: FlagState; source: FlagSource; sameMobile: boolean;
  employeeNumber: string; name: string; position: string; branch: string; startDate: string; endDate: string | null;
  /** Whether this Staff member also holds Employee Information, which the confirmed details need. */
  canSeeDetails: boolean;
};

/** Shown only after HR confirmed, and only to Staff holding Employee Information. The reason for leaving is never part of it. */
export type FlagDetails = {
  employeeId: number; position: string; branch: string; startDate: string; endDate: string | null; status: string;
  rehireEligible: boolean | null; rehireRemark: string | null;
};

export type FormerEmployee = { id: number; employeeNumber: string; name: string; position: string; branch: string };

export const SEARCH_MIN = 2;
export const SEARCH_MAX = 60;
export const matchedOnLabel = (source: FlagSource) => (source === "manual" ? "Linked by HR" : "First and last name");
export const badgeLabel = (state: FlagState) => (state === "confirmed" ? "Previous employee" : "Previous employee?");
/** A warning shows only for a person marked not eligible for rehire. No answer on record, or eligible, shows none. */
export const notEligible = (details: Pick<FlagDetails, "rehireEligible">) => details.rehireEligible === false;

/** A search needs 2 to 60 characters once trimmed and collapsed; anything else is not searched. */
export const cleanSearch = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  const text = value.trim().replace(/\s+/g, " ");
  return text.length >= SEARCH_MIN && text.length <= SEARCH_MAX ? text : null;
};
