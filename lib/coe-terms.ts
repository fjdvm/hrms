/** The rules of a certificate of employment that need no database: who can be issued one, what it states, and what the email says. */
export const COE_LINK_DAYS = 7;
export const COE_STATUSES = ["Probationary", "Regular", "Resigned", "Terminated", "AWOL"] as const;
export type CoeContent = "without" | "with";

/** The facts a certificate states. Never a reason for leaving, a government ID or a contact detail. */
export type CoeSnapshot = {
  name: string; position: string; startDate: string; endDate: string | null; monthlyPay: number | null; issuedOn: string;
};

export type CoeFacts = {
  status: string; name: string | null; position: string; startDate: string; endDate: string | null; monthlyPay: number;
  email: string | null; hasLetter: boolean;
};

/** Why a certificate cannot be issued, in words for the dialog; null when it can. */
export function coeProblem(facts: CoeFacts | undefined, content: unknown, canSeePay: boolean): string | null {
  if (content !== "without" && content !== "with") return "Choose what to include.";
  if (content === "with" && !canSeePay) return "Only HR with permission to view pay can include compensation.";
  if (!facts) return "That Employee record no longer exists.";
  if (!(COE_STATUSES as readonly string[]).includes(facts.status)) return "A certificate can be issued once the Employee has started.";
  if (!facts.name) return "This Employee has no name on record.";
  if (!facts.email) return "This Employee has no personal email on record.";
  if (facts.status === "Resigned" && !facts.hasLetter) return "A resigned Employee needs a resignation letter on record before a certificate can be issued.";
  return null;
}

export function buildSnapshot(facts: CoeFacts, content: CoeContent, issuedOn: string): CoeSnapshot {
  return { name: facts.name ?? "", position: facts.position, startDate: facts.startDate, endDate: facts.endDate,
    monthlyPay: content === "with" ? facts.monthlyPay : null, issuedOn };
}

/** The email carries only the secure link. */
export const coeEmail = (details: { name: string; url: string; days?: number }) => ({
  title: "Your certificate of employment",
  body: `Dear ${details.name},\n\nYour certificate of employment is ready. Use this secure link to download it. The link expires in ${details.days ?? COE_LINK_DAYS} days:\n\n${details.url}\n\nBren Raphael's`,
});
