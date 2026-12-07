import { cleanMultiline } from "../validators/text";
import { REMARK_MAX, textProblem, type HoldKind } from "./holds-terms";

/** The wording and rules of "Erase personal data now" (#633) that need no database. */
export const REQUESTERS = ["subject", "representative", "authority"] as const;
export type Requester = (typeof REQUESTERS)[number];
export const REQUESTER_LABEL: Record<Requester, (kind: HoldKind) => string> = {
  subject: (kind) => (kind === "employee" ? "The former employee" : "The applicant"),
  representative: () => "Their representative",
  authority: () => "A government agency or court",
};

/** Only these roles may erase, on top of holding the record's Module. */
export const ERASE_ROLES = ["Super Admin", "HRMS Manager", "Admin"] as const;
export const SEPARATED_STATUSES = ["Resigned", "Terminated", "AWOL"] as const;

export type EraseInput = { requestedBy: unknown; receivedOn: unknown; confirmed: unknown; remark?: unknown };
export type CleanErase = { requestedBy: Requester; receivedOn: string; remark: string | null };

/** Validates the dialog's answers: who asked, when it was received (today or earlier), the identity check, and an optional remark. */
export function eraseProblem(input: EraseInput, today: string): { problem: string } | { erase: CleanErase } {
  if (typeof input.requestedBy !== "string" || !(REQUESTERS as readonly string[]).includes(input.requestedBy)) return { problem: "Choose who the request was received from." };
  const date = input.receivedOn;
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) || new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date) return { problem: "Enter the date the request was received." };
  if (date > today) return { problem: "The date received cannot be in the future." };
  if (input.confirmed !== true) return { problem: "Confirm that you verified who is asking." };
  let remark: string | null = null;
  if (input.remark !== undefined && input.remark !== null && input.remark !== "") {
    if (typeof input.remark !== "string") return { problem: "Remark is not valid." };
    remark = cleanMultiline(input.remark) || null;
    const problem = remark ? textProblem("Remark", remark, REMARK_MAX) : null;
    if (problem) return { problem };
  }
  return { erase: { requestedBy: input.requestedBy as Requester, receivedOn: date, remark } };
}

/** The date payroll and statutory records stay until: the last working day plus the Employee retention period, in whole years. */
export function keptUntil(endedOn: string, years: number): string {
  const [year, month, day] = endedOn.split("-").map(Number);
  const date = new Date(Date.UTC(year + years, month - 1, day));
  if (date.getUTCMonth() !== month - 1) date.setUTCDate(0);
  return date.toISOString().slice(0, 10);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2031-10-31" as "31 Oct 2031". */
export const dayLabel = (date: string) => { const [year, month, day] = date.split("-").map(Number); return `${day} ${MONTHS[month - 1]} ${year}`; };

/** What the dialog says is erased and what stays, before the Staff member confirms. */
export const erasedNote = (kind: HoldKind, keptUntilDate: string | null) => kind === "employee"
  ? `Erased now: personal and contact details, documents and files, the resume and application answers. Kept for the legal period: payroll and statutory records${keptUntilDate ? ` until ${dayLabel(keptUntilDate)}` : ""}, and a minimal rehire record (name, dates, rehire eligibility, no reason).`
  : "Erased now: personal and contact details, documents and files, notes and offer details, and the Careers account. Kept: the Application's stages, dates and scores, without the name or contact details.";
