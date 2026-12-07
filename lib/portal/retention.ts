import { cookies } from "next/headers";
import { retentionHoldsFor } from "../retention/holds";
import { SESSION_COOKIE } from "./config";

/** Retention holds for the Staff member making this request. */
export async function retentionHoldsForRequest() {
  return retentionHoldsFor((await cookies()).get(SESSION_COOKIE)?.value);
}
