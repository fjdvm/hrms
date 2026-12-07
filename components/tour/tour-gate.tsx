import { database } from "@/lib/database";
import { seenVersions } from "@/lib/tour/seen";
import { stepsToStart } from "@/lib/tour/select";
import { Tour } from "./tour";

/**
 * Decides whether the tour starts by itself. It runs behind Suspense and only for a Staff member the Portal marked eligible, so it never delays
 * a page and an ineligible account has nothing read or written for the tour.
 */
export async function TourGate({ staffId, permittedPages }: { staffId: string; permittedPages: string[] }) {
  const steps = stepsToStart({ eligible: true, seenVersions: await seenVersions(database, staffId), permittedPages });
  return steps.length === 0 ? null : <Tour steps={steps} />;
}
