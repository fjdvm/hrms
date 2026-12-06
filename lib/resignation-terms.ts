// What a resignation is: the reasons, the inputs, what is valid and the emails. No database or server imports, so the dialogs (client
// components) share them with the module. The reason for leaving is HR-only: it never appears in an email, an Activity row or an Audit Event.
import { cleanMultiline, hasDisallowedText } from "./validators/text";
import { isValidDate } from "./offer-terms";
import { CANCEL_CUTOFF_DAYS, cancelDeadline, canCancel, canChangeLastDay } from "./resignation-dates";

/** The reasons HR can pick, in the order of the dropdown. This is the only place the list is kept. */
export const RESIGNATION_REASONS = ["Better opportunity", "Personal or family", "Relocation", "Health", "Studies", "Dissatisfaction", "Other"] as const;
export type ResignationReason = (typeof RESIGNATION_REASONS)[number];
/** Only these statuses can resign. */
export const RESIGNING_STATUSES = ["Probationary", "Regular"] as const;
export const RESIGNATION_REMARK_LIMIT = 300;

export type RecordResignationInput = {
  letterFileId: string; receivedOn: string; lastWorkingDay: string; reason: ResignationReason; rehireEligible: boolean; rehireRemark: string; emailEmployee: boolean;
};
export type ChangeLastDayInput = { lastWorkingDay: string };
export type CancelResignationInput = { remark: string; proofFileId?: string };

export const cleanResignationRemark = (remark: unknown) => (typeof remark === "string" ? cleanMultiline(remark) : "");
const remarkProblem = (remark: unknown, label: string) =>
  typeof remark !== "string" || hasDisallowedText(remark) ? `The ${label} has characters that can't be saved.`
    : cleanResignationRemark(remark).length > RESIGNATION_REMARK_LIMIT ? `Keep the ${label} under ${RESIGNATION_REMARK_LIMIT} characters.` : undefined;
const asInput = (input: unknown) => (input && typeof input === "object" ? input : {}) as Record<string, unknown>;

/** Why this resignation cannot be recorded, or undefined when it can. `today` is the Manila date. */
export function recordProblem(input: unknown, current: { status: string }, today: string): string | undefined {
  if (!(RESIGNING_STATUSES as readonly string[]).includes(current.status)) return "Only a Probationary or Regular Employee can resign.";
  const { letterFileId, receivedOn, lastWorkingDay, reason, rehireEligible, rehireRemark, emailEmployee } = asInput(input);
  if (typeof letterFileId !== "string" || !letterFileId || letterFileId.length > 200) return "Attach the resignation letter.";
  if (!isValidDate(receivedOn)) return "Choose the date the letter was received.";
  if (receivedOn > today) return "The date received can't be in the future.";
  if (!isValidDate(lastWorkingDay)) return "Choose the last working day.";
  if (lastWorkingDay < receivedOn) return "The last working day can't be before the date received.";
  if (lastWorkingDay < today) return "The last working day can't be in the past.";
  if (!(RESIGNATION_REASONS as readonly string[]).includes(reason as string)) return "Choose a reason.";
  if (typeof rehireEligible !== "boolean") return "Choose whether the Employee is eligible for rehire.";
  if (typeof emailEmployee !== "boolean") return "Choose whether to email the Employee.";
  return rehireRemark === undefined || rehireRemark === "" ? undefined : remarkProblem(rehireRemark, "remark");
}

/** Why the last working day cannot be changed to this, or undefined when it can. */
export function lastDayProblem(input: unknown, current: { status: string; receivedOn: string; lastWorkingDay: string }, today: string): string | undefined {
  if (current.status !== "Active") return "This resignation is no longer active.";
  if (!canChangeLastDay(current.lastWorkingDay, today)) return "The last working day has arrived, so it can't be changed any more.";
  const { lastWorkingDay } = asInput(input);
  if (!isValidDate(lastWorkingDay)) return "Choose the last working day.";
  if (lastWorkingDay === current.lastWorkingDay) return "Choose a date other than the current last working day.";
  if (lastWorkingDay < current.receivedOn) return "The last working day can't be before the date received.";
  if (lastWorkingDay < today) return "The last working day can't be in the past.";
  return undefined;
}

const dayOf = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export const resignationDay = dayOf;

/** Why the resignation cannot be cancelled, or undefined when it can. Refused once the Manila date is past 10 days before the last working day. */
export function cancelProblem(input: unknown, current: { status: string; lastWorkingDay: string }, today: string): string | undefined {
  if (current.status !== "Active") return "This resignation is no longer active.";
  if (!canCancel(current.lastWorkingDay, today)) return `This resignation can no longer be cancelled. Cancelling closed on ${dayOf(cancelDeadline(current.lastWorkingDay))}, ${CANCEL_CUTOFF_DAYS} days before the last working day.`;
  const { remark } = asInput(input);
  if (typeof remark !== "string" || !cleanResignationRemark(remark)) return "Write the remark for the cancellation.";
  return remarkProblem(remark, "remark");
}

/** The confirmation email for a recorded resignation. It carries the last working day only: no reason, no eligibility, no remark. */
export const resignationEmail = (details: { name: string; lastWorkingDay: string }) => ({
  title: "Your resignation is recorded",
  body: `Dear ${details.name},\n\nWe have recorded your resignation. Your last working day is ${dayOf(details.lastWorkingDay)}.\n\nBren Raphael's`,
});

/** The confirmation email for a cancelled resignation. */
export const cancellationEmail = (details: { name: string }) => ({
  title: "Your resignation is cancelled",
  body: `Dear ${details.name},\n\nYour resignation has been cancelled and you continue to work with us.\n\nBren Raphael's`,
});

/** One resignation as the Employee page shows it. The reason and rehire fields are present only for Staff with the HR-sensitive permission. */
export type ResignationSummary = {
  id: string; status: "Active" | "Cancelled" | "Completed"; receivedOn: string; lastWorkingDay: string; lastDayChanges: number;
  letterFileName: string; letterUrl: string; emailEmployee: boolean; accessCutoff: "Scheduled" | "Confirmed" | "Withdrawn" | null;
  recordedByName: string; recordedAt: string;
  cancelRemark: string | null; cancelProofFileName: string | null; cancelProofUrl: string | null; cancelledByName: string | null; cancelledAt: string | null;
  reason?: string; rehireEligible?: boolean; rehireRemark?: string | null;
};
