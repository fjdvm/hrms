// How an unconfirmed access cut-off reads on the Employee page. No database or server imports.
import type { PendingCutOff } from "./access-cutoff-read";

/** The red chip beside the status. */
export const pendingChip = (pending: Pick<PendingCutOff, "kind">) => pending.kind === "cut" ? "Access removal pending" : "Access restore pending";

export const pendingTitle = (pending: Pick<PendingCutOff, "kind">) => pending.kind === "cut" ? "Login access is still active" : "Login access may still be off";

/** The banner sentence: what the Portal has not confirmed, that HRMS keeps retrying, and where it shows until it succeeds. Pronoun-neutral. */
export function pendingBody(pending: Pick<PendingCutOff, "kind">, firstName: string): string {
  const what = pending.kind === "cut" ? `that ${firstName}'s login was disabled` : `that ${firstName}'s login was restored`;
  return `The Portal didn't confirm ${what}. HRMS keeps retrying. This shows in Needs attention until it succeeds.`;
}
