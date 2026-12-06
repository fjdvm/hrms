// "Request a new file": why HR asks for a replacement, the rules for a request and its wording.
// No database or server imports, so the dialog (a client component) shares them with the module.
import { cleanMultiline, cleanText, hasDisallowedText } from "./validators/text";
import { DOCUMENT_TYPES, documentLabel, type DocumentType } from "./offer-documents";
import { isValidDate } from "./offer-terms";

export const REPLACEMENT_REASONS = [
  { value: "unreadable", label: "Unreadable" },
  { value: "wrong-document", label: "Wrong document" },
  { value: "expired", label: "Expired" },
  { value: "incomplete", label: "Incomplete" },
  { value: "other", label: "Other" },
] as const;
export type ReplacementReason = (typeof REPLACEMENT_REASONS)[number]["value"];
export type ReplacementStatus = "open" | "resubmitted" | "cancelled";
export const REASON_DETAIL_LIMIT = 200;
export const REPLACEMENT_MESSAGE_LIMIT = 500;

export type ReplacementInput = { type: DocumentType; reason: ReplacementReason; reasonDetail?: string; dueDate: string; message?: string; emailApplicant: boolean };
/** An open request as Staff see it on the Offer. */
export type ReplacementRequest = {
  id: number; type: DocumentType; reason: ReplacementReason; reasonDetail: string | null; message: string | null; dueDate: string;
  status: ReplacementStatus; requestedBy: string; requestedAt: Date; resolvedAt: Date | null; resolvedBy: string | null;
};
/** A file that was replaced. Staff only. */
export type ReplacedFile = { id: number; type: DocumentType; fileName: string | null; source: "application" | "upload"; replacedBy: "applicant" | "staff"; replacedAt: Date };

export const reasonLabel = (reason: ReplacementReason) => REPLACEMENT_REASONS.find((item) => item.value === reason)!.label;
/** "Wrong document", or the free text HR wrote for Other. */
export const reasonText = (reason: ReplacementReason, detail: string | null | undefined) => (reason === "other" && detail ? detail : reasonLabel(reason));

export const cleanReasonDetail = (value: unknown) => (typeof value === "string" ? cleanText(value) : "");
export const cleanReplacementMessage = (value: unknown) => (typeof value === "string" ? cleanMultiline(value) : "");

/** "Replaced by Applicant" or "Replaced by Staff", the note Staff see beside a file that was replaced. */
export const replacedNote = (by: ReplacedFile["replacedBy"]) => (by === "applicant" ? "Replaced by Applicant" : "Replaced by Staff");

/** Overdue is only a flag: the request keeps waiting and nothing is forfeited or blocked. */
export const isReplacementOverdue = (request: Pick<ReplacementRequest, "status" | "dueDate">, today: string) => request.status === "open" && request.dueDate < today;

/** Why a request cannot be sent, or undefined when it can. The module and the dialog share it. */
export function replacementProblem(input: unknown, today: string): string | undefined {
  const { type, reason, reasonDetail, dueDate, message, emailApplicant } = (input && typeof input === "object" ? input : {}) as Partial<ReplacementInput>;
  if (!type || !DOCUMENT_TYPES.includes(type)) return "Choose the document to replace.";
  if (!REPLACEMENT_REASONS.some((item) => item.value === reason)) return "Choose why a new file is needed.";
  if (reason === "other") {
    const detail = cleanReasonDetail(reasonDetail);
    if (!detail) return "Write the reason.";
    if (typeof reasonDetail !== "string" || hasDisallowedText(reasonDetail)) return "The reason has characters that can't be saved.";
    if (detail.length > REASON_DETAIL_LIMIT) return `Keep the reason under ${REASON_DETAIL_LIMIT} characters.`;
  }
  if (!isValidDate(dueDate)) return "Choose the date they should submit by.";
  if (dueDate < today) return "The due date can't be in the past.";
  if (message !== undefined && message !== "") {
    if (typeof message !== "string" || hasDisallowedText(message)) return "The message has characters that can't be saved.";
    if (cleanReplacementMessage(message).length > REPLACEMENT_MESSAGE_LIMIT) return `Keep the message under ${REPLACEMENT_MESSAGE_LIMIT} characters.`;
  }
  if (typeof emailApplicant !== "boolean") return "Choose whether to email the applicant.";
  return undefined;
}

const dayOf = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** The email to the Applicant: which document, why, the due date and HR's message. */
export function replacementEmail(details: { applicantName: string; role: string; type: DocumentType; reason: ReplacementReason; reasonDetail?: string; dueDate: string; message?: string }) {
  const message = details.message?.trim();
  return {
    title: `Please send a new ${documentLabel(details.type)} for your ${details.role} application`,
    body: [
      `Dear ${details.applicantName},`,
      `We need a new file for ${documentLabel(details.type)}. Reason: ${reasonText(details.reason, details.reasonDetail)}.`,
      `Please upload it by ${dayOf(details.dueDate)} on your application page on the Careers site.`,
      ...(message ? [message] : []),
      "Thank you.",
    ].join("\n\n"),
  };
}

/** The Offer history line, e.g. "NBI clearance · Unreadable · due 10 Nov 2026". */
export const replacementSummary = (type: DocumentType, reason: ReplacementReason, detail: string | null | undefined, dueDate: string) =>
  `${documentLabel(type)} · ${reasonText(reason, detail)} · due ${dayOf(dueDate)}`;
