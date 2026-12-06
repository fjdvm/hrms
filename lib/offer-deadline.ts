// The rules for an Offer's document deadline: when it is overdue, the one extension, and the forfeit wording.
// No database or server imports, so the dialogs (client components) share them with the module.
import { cleanMultiline, hasDisallowedText } from "./validators/text";
import { isValidDate } from "./offer-terms";

export const EXTENSION_MAX_DAYS = 7;
export const REMARK_LIMIT = 300;
/** The reason the Application is Rejected with when an Offer is forfeited. */
export const FORFEIT_REASON = "Offer forfeited: documents not submitted";

/** An extension on record: the previous and new due dates, why, who and when. */
export type DeadlineExtension = { previousDueDate: string; newDueDate: string; remark: string; actorName: string; extendedAt: Date; emailed: boolean };
/** The Offer's document deadline: the latest due date among the documents still Requested. Null when nothing is Requested. */
export type DocumentDeadline = {
  dueDate: string | null;
  /** Whole days past the due date, 0 while it has not passed. */
  daysOverdue: number;
  /** Past due and some documents still missing. Only an Offer that is Accepted and not forfeited can be overdue. */
  overdue: boolean;
  extension: DeadlineExtension | null;
};

const dayNumber = (date: string) => Math.floor(new Date(`${date}T00:00:00Z`).getTime() / 86_400_000);
export const addDays = (date: string, days: number) => new Date((dayNumber(date) + days) * 86_400_000).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => dayNumber(to) - dayNumber(from);

/** Days overdue, or 0. */
export const daysOverdue = (dueDate: string | null, today: string) => (dueDate !== null && dueDate < today ? daysBetween(dueDate, today) : 0);

export type ExtensionInput = { newDueDate: string; remark: string; emailApplicant: boolean };
export const cleanRemark = (remark: unknown) => (typeof remark === "string" ? cleanMultiline(remark) : "");

/** Why an extension cannot be given, or undefined when it can. The module and the dialog share it. */
export function extensionProblem(input: unknown, deadline: Pick<DocumentDeadline, "dueDate" | "overdue" | "extension">, today: string): string | undefined {
  if (deadline.extension) return "This Offer's deadline was already extended once. A second extension is not allowed.";
  if (!deadline.overdue || deadline.dueDate === null) return "Only an Offer with overdue documents can be extended.";
  const { newDueDate, remark, emailApplicant } = (input && typeof input === "object" ? input : {}) as Partial<ExtensionInput>;
  if (!isValidDate(newDueDate)) return "Choose the new deadline.";
  if (newDueDate <= deadline.dueDate) return "The new deadline must be after the current due date.";
  if (newDueDate > addDays(deadline.dueDate, EXTENSION_MAX_DAYS)) return `An extension is at most ${EXTENSION_MAX_DAYS} days after the current due date.`;
  if (newDueDate < today) return "The new deadline can't be in the past.";
  const text = cleanRemark(remark);
  if (!text) return "Write the reason for the extension.";
  if (typeof remark !== "string" || hasDisallowedText(remark)) return "The remark has characters that can't be saved.";
  if (text.length > REMARK_LIMIT) return `Keep the remark under ${REMARK_LIMIT} characters.`;
  if (typeof emailApplicant !== "boolean") return "Choose whether to email the applicant.";
  return undefined;
}

/** Why an optional forfeit remark cannot be saved, or undefined when it is empty or fine. */
export function forfeitRemarkProblem(remark: unknown): string | undefined {
  if (remark === undefined || remark === null || remark === "") return undefined;
  if (typeof remark !== "string" || hasDisallowedText(remark)) return "The remark has characters that can't be saved.";
  return cleanRemark(remark).length > REMARK_LIMIT ? `Keep the remark under ${REMARK_LIMIT} characters.` : undefined;
}

/** The latest date an extension can move the deadline to that has not passed, or null when none is left (the deadline passed over a week ago). */
export const latestExtension = (dueDate: string, today: string) => {
  const latest = addDays(dueDate, EXTENSION_MAX_DAYS);
  return latest < today ? null : latest;
};

const dayOf = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** The email for an extension. It carries the new deadline only: no remark, no names of documents. */
export const extensionEmail = (details: { applicantName: string; role: string; newDueDate: string }) => ({
  title: `New deadline for your ${details.role} documents`,
  body: `Dear ${details.applicantName},\n\nWe've extended the deadline for your pre-employment documents to ${dayOf(details.newDueDate)}. Please submit them on your application page on the Careers site by then.\n\nBren Raphael's`,
});

/** The email when an Offer is forfeited. */
export const forfeitEmail = (details: { applicantName: string; role: string }) => ({
  title: `Your ${details.role} job offer has ended`,
  body: `Dear ${details.applicantName},\n\nWe did not receive your pre-employment documents, so your job offer for ${details.role} has ended. Thank you for your time, and we wish you the very best.\n\nBren Raphael's`,
});

/** "7 days" or "1 day". */
export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
