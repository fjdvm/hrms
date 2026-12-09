import { revalidatePath } from "next/cache";
import { database } from "@/lib/database";
import { isPosCaller } from "@/lib/pos-caller";
import { unauthorized, readBody } from "@/lib/careers-caller";
import { applyPosStaffMove, parsePosStaffMove, PosStaffMoveError } from "@/lib/workplaces/pos-staff-move";

const headers = { "Cache-Control": "private, no-store" };

/**
 * The POS tells HRMS a staff member was assigned to another store or bazaar (ADR 0012). HRMS moves the linked Employee there and answers 200 with
 * what it did (`moved`, `unchanged`, `not-cashier`, `not-linked`, `unknown-workplace`, `closed-workplace` or `not-working`); any 2xx counts as delivered for the POS.
 * Nothing in the body is logged.
 */
export async function POST(request: Request) {
  if (!isPosCaller(request)) return unauthorized();
  const body = await readBody(request);
  try {
    const outcome = await applyPosStaffMove(database, parsePosStaffMove(body));
    // The list, the profile card and the employment history all show the new workplace on the next visit, not only after a manual refresh.
    if (outcome === "moved") revalidatePath("/employee-information", "layout");
    return Response.json({ outcome }, { headers });
  } catch (error) {
    if (error instanceof PosStaffMoveError) return Response.json({ error: "invalid", message: "The request is not valid." }, { status: 400, headers });
    console.error("POS staff reassignment failed");
    return Response.json({ error: "unavailable", message: "Something went wrong. Try again." }, { status: 503, headers });
  }
}
