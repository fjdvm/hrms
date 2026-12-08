import { database } from "@/lib/database";
import { isPosCaller } from "@/lib/pos-caller";
import { unauthorized, readBody } from "@/lib/careers-caller";
import { parsePosBranches, PosBranchListError } from "@/lib/workplaces/pos-branches";
import { applyPosBranches, WorkplaceNameClash } from "@/lib/workplaces/apply-pos-branches";

const headers = { "Cache-Control": "private, no-store" };
const KINDS = ["added", "renamed", "retyped", "closed", "reopened", "resync"];

/**
 * The POS tells HRMS a store or bazaar changed (POS plan 4.2). The body carries the full list, which is applied exactly as the read on screen open
 * is, so a call can never leave HRMS half updated. Any 2xx counts as delivered for the POS. Nothing in the body is logged.
 */
export async function POST(request: Request) {
  if (!isPosCaller(request)) return unauthorized();
  const body = await readBody(request);
  const change = body?.change as { kind?: unknown } | undefined;
  if (!body || !change || typeof change !== "object" || typeof change.kind !== "string" || !KINDS.includes(change.kind)) {
    return Response.json({ error: "invalid", message: "The request is not valid." }, { status: 400, headers });
  }
  try {
    const applied = await applyPosBranches(database, parsePosBranches(body.branches), "change-call");
    return Response.json({ applied }, { headers });
  } catch (error) {
    if (error instanceof PosBranchListError) return Response.json({ error: "invalid", message: "The branch list is not valid." }, { status: 400, headers });
    if (error instanceof WorkplaceNameClash) return Response.json({ error: "name-clash", message: "A branch has the name of an HRMS workplace." }, { status: 409, headers });
    console.error("POS branch change failed");
    return Response.json({ error: "unavailable", message: "Something went wrong. Try again." }, { status: 503, headers });
  }
}
