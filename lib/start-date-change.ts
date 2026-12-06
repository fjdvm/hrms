// The rules for changing an Onboarding Employee's start date: what is valid, how far the probation end moves, and the email.
// No database or server imports, so the dialogs (client components) share them with the module.
import { addDays, daysBetween, plural } from "./offer-deadline";
import { cleanMultiline, hasDisallowedText } from "./validators/text";
import { isValidDate } from "./offer-terms";

export const START_DATE_REMARK_LIMIT = 300;
/** The only status in which the start date can still be changed. Any other status locks the action. */
export const START_DATE_CHANGE_STATUS = "Onboarding";

export type StartDateChangeInput = { newStartDate: string; remark: string; proofFileId?: string; emailApplicant: boolean };
export type StartDateChangeCurrent = { startDate: string; status: string };

export const cleanStartDateRemark = (remark: unknown) => (typeof remark === "string" ? cleanMultiline(remark) : "");

/** The probation end date after the start date moves: the same number of days later or earlier. No probation stays none. */
export const shiftedProbationEnd = (previousStart: string, newStart: string, probationEnd: string | null) =>
  probationEnd === null ? null : addDays(probationEnd, daysBetween(previousStart, newStart));

/** "Moves 7 days later." or "Moves 3 days earlier.", for the hint under the date field. Empty when the date has not moved. */
export function moveLabel(previousStart: string, newStart: string): string {
  const days = daysBetween(previousStart, newStart);
  if (!isValidDate(newStart) || days === 0) return "";
  return `Moves ${plural(Math.abs(days), "day")} ${days > 0 ? "later" : "earlier"}.`;
}

/**
 * Why the start date cannot be changed to this, or undefined when it can. The dialog checks before sending and the module checks
 * again. `today` is the Manila date: a start date cannot be moved into the past.
 */
export function startDateChangeProblem(input: unknown, current: StartDateChangeCurrent, today: string): string | undefined {
  if (current.status !== START_DATE_CHANGE_STATUS) return "The start date can only be changed while the Employee is Onboarding.";
  const { newStartDate, remark, emailApplicant } = (input && typeof input === "object" ? input : {}) as Partial<StartDateChangeInput>;
  if (!isValidDate(newStartDate)) return "Choose the new start date.";
  if (newStartDate === current.startDate) return "Choose a date other than the current start date.";
  if (newStartDate < today) return "The new start date can't be in the past.";
  const text = cleanStartDateRemark(remark);
  if (!text) return "Write the reason for the change.";
  if (typeof remark !== "string" || hasDisallowedText(remark)) return "The remark has characters that can't be saved.";
  if (text.length > START_DATE_REMARK_LIMIT) return `Keep the remark under ${START_DATE_REMARK_LIMIT} characters.`;
  if (typeof emailApplicant !== "boolean") return "Choose whether to email the applicant.";
  return undefined;
}

const dayOf = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** The email for a start date change. It carries the new date only: no remark, no proof, no probation date. */
export const startDateEmail = (details: { applicantName: string; role: string; newStartDate: string }) => ({
  title: `Your ${details.role} start date has changed`,
  body: `Dear ${details.applicantName},\n\nYour start date for ${details.role} is now ${dayOf(details.newStartDate)}. You can see it on your application page on the Careers site.\n\nBren Raphael's`,
});

/** One row of the Start date history, newest first. `previousStartDate` and the probation dates are null on the original entry. */
export type StartDateHistoryEntry = {
  id: string; startDate: string; previousStartDate: string | null; probationEnd: string | null; remark: string;
  proofFileName: string | null; proofUrl: string | null; actorName: string; occurredAt: string; current: boolean; original: boolean;
};
