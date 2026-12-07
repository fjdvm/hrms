import { call } from "./call";

/** HRMS → Portal access cut-off contract (auth tickets #351, #352). */
export const CUTOFF_PATH = "/api/integrations/users/cut-off";
export const WITHDRAW_CUTOFF_PATH = `${CUTOFF_PATH}/withdraw`;

export type CutOffReason = "Resigned" | "Terminated" | "AWOL";
type Who = { reference: string | null; workEmail: string };
export type CutOffRequest = Who & { reason: CutOffReason; requestedBy: string; cutOffAt: string };

/** `no-account`: the Portal has no User for this work email, so there is nothing to cut. `refused` is a Portal refusal that retrying cannot fix on its own. */
export type PortalOutcome = { kind: "confirmed" } | { kind: "no-account" } | { kind: "refused"; code: string } | { kind: "unavailable" };

/** The two Portal calls, behind one seam so tests and the sync worker never see a URL. */
export type AccessCutOffPortal = {
  cut(request: CutOffRequest): Promise<PortalOutcome>;
  withdraw(request: Who): Promise<PortalOutcome>;
};

async function outcome(response: Response | null): Promise<PortalOutcome> {
  if (!response) return { kind: "unavailable" };
  if (response.ok) return { kind: "confirmed" };
  if (response.status === 404) return { kind: "no-account" };
  const code = ((await response.json().catch(() => null)) as { error?: unknown } | null)?.error;
  return response.status === 409 && typeof code === "string" ? { kind: "refused", code: code.slice(0, 60) } : { kind: "unavailable" };
}

const who = ({ reference, workEmail }: Who) => ({ ...(reference ? { reference } : {}), workEmail });

export const portalAccessCutOff: AccessCutOffPortal = {
  cut: async (request) => outcome(await call(CUTOFF_PATH, "POST", { ...who(request), reason: request.reason, requestedBy: { name: request.requestedBy }, cutOffAt: request.cutOffAt })),
  withdraw: async (request) => outcome(await call(WITHDRAW_CUTOFF_PATH, "POST", who(request))),
};
