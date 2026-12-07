import { createHmac } from "node:crypto";

/** What Careers answered: the account is gone, a retention hold stopped it, or it could not be done now (retry later). */
export type CareersOutcome = "removed" | "held" | "pending";
export type CareersErase = (applicantId: string) => Promise<CareersOutcome>;

/**
 * Asks Careers to delete an Applicant's account (`POST /api/hr-ats/accounts/erase`, fjdvm/brenraphaels-ecommerce#468), signed like the HR-ATS webhook with
 * `HR_ATS_WEBHOOK_SECRET`. It is repeat-safe. Careers unreachable or not configured reads as pending; the nightly job retries it.
 */
export const careersAccountErase: CareersErase = async (applicantId) => {
  try {
    const base = new URL(process.env.CAREERS_URL ?? "");
    const secret = process.env.HR_ATS_WEBHOOK_SECRET;
    if (base.protocol !== "https:" || !secret) return "pending";
    const body = JSON.stringify({ applicantId });
    const response = await fetch(new URL("/api/hr-ats/accounts/erase", base), {
      method: "POST", body, signal: AbortSignal.timeout(10_000),
      headers: { "Content-Type": "application/json", "X-HR-ATS-Signature": `sha256=${createHmac("sha256", secret).update(body).digest("hex")}` },
    });
    if (response.status === 409) return "held";
    if (!response.ok) return "pending";
    const answer = (await response.json().catch(() => null)) as { status?: string } | null;
    return answer?.status === "erased" ? "removed" : "pending";
  } catch {
    return "pending";
  }
};
