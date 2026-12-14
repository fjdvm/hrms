import { cleanMultiline, cleanText, hasDisallowedText } from "../validators/text";

/** The wording and rules of a retention hold that need no database (#629). */
export type HoldKind = "employee" | "applicant";
export const HOLD_KINDS: readonly HoldKind[] = ["employee", "applicant"];
/** The Module a Staff member must hold to place, lift or see a hold on this kind of record. */
export const HOLD_MODULE = { employee: "Employee Information", applicant: "Applications" } as const;
export const REASON_MAX = 200;
export const REMARK_MAX = 500;
/** The reasons offered for a hold, with "Other" for HR to type one (still checked and limited like any reason). */
export const HOLD_REASONS = ["Pending complaint or dispute", "Legal or regulatory requirement", "Ongoing audit or investigation", "Applicant or employee requested it"] as const;
export const OTHER_REASON = "Other";
export const ENDING_SOON_DAYS = 14;

export type HoldInput = { reason: unknown; remark?: unknown; endsOn?: unknown };
export type CleanHold = { reason: string; remark: string | null; endsOn: string | null };

/** A run of 7 or more digits, or 9 or more digits split by spaces or dashes: an ID, mobile or account number, never part of a reason. */
export const hasLongDigitRun = (text: string) => /\d{7}/.test(text) || /\d(?:[\s-]?\d){8}/.test(text);

export const textProblem = (label: string, text: string, max: number) => {
  if (hasDisallowedText(text)) return `${label} has characters that are not allowed.`;
  if (text.length > max) return `${label} must be ${max} characters or fewer.`;
  if (hasLongDigitRun(text)) return `${label} cannot hold ID, phone or account numbers. Leave personal details out.`;
  return null;
};

/** Validates a hold's reason (required), remark and end date (optional, today or later). Returns the cleaned values or the message for the dialog. */
export function holdProblem(input: HoldInput, today: string): { problem: string } | { hold: CleanHold } {
  if (typeof input.reason !== "string") return { problem: "Enter a reason." };
  const reason = cleanText(input.reason);
  if (!reason) return { problem: "Enter a reason." };
  const reasonProblem = textProblem("Reason", reason, REASON_MAX);
  if (reasonProblem) return { problem: reasonProblem };
  let remark: string | null = null;
  if (input.remark !== undefined && input.remark !== null && input.remark !== "") {
    if (typeof input.remark !== "string") return { problem: "Remark is not valid." };
    remark = cleanMultiline(input.remark) || null;
    const remarkProblem = remark ? textProblem("Remark", remark, REMARK_MAX) : null;
    if (remarkProblem) return { problem: remarkProblem };
  }
  let endsOn: string | null = null;
  if (input.endsOn !== undefined && input.endsOn !== null && input.endsOn !== "") {
    if (typeof input.endsOn !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(input.endsOn) || Number.isNaN(Date.parse(`${input.endsOn}T00:00:00Z`)) || new Date(`${input.endsOn}T00:00:00Z`).toISOString().slice(0, 10) !== input.endsOn) return { problem: "Enter a valid end date." };
    if (input.endsOn < today) return { problem: "The end date cannot be in the past." };
    endsOn = input.endsOn;
  }
  return { hold: { reason, remark, endsOn } };
}

/** The record a hold sits on, as the badge and banner show it. The reason and remark are for Staff who hold the Module only. */
export type HoldSummary = { id: number; placedByName: string; placedOn: string; endsOn: string | null; reason: string; remark: string | null };
