"use server";

import { cookies } from "next/headers";
import { database } from "@/lib/database";
import { accessFor } from "@/lib/portal/access";
import { SESSION_COOKIE } from "@/lib/portal/config";
import { recordSeen, type TourOutcome } from "@/lib/tour/seen";

/**
 * Records that the signed-in Staff member finished, skipped or closed the tour (Done, Skip tour or Escape). The Portal is asked again here, so
 * only a signed-in, tour-eligible account is ever recorded; anyone else changes nothing. A replay records the current version again. Called once when the tour ends: no timer, no polling.
 */
export async function endTour(outcome: TourOutcome, replay = false): Promise<{ ok: boolean }> {
  if (outcome !== "completed" && outcome !== "skipped") return { ok: false };
  const result = await accessFor((await cookies()).get(SESSION_COOKIE)?.value).overview();
  if (result.decision !== "allowed" || !result.tourEligible) return { ok: false };
  await recordSeen(database, result.staff.id ?? result.staff.username, outcome, undefined, replay === true);
  return { ok: true };
}
