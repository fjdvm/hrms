import { cookies } from "next/headers";
import { retentionErasureFor } from "../retention/erase";
import { retentionHoldsFor } from "../retention/holds";
import { SESSION_COOKIE } from "./config";

/** Retention holds for the Staff member making this request. */
export async function retentionHoldsForRequest() {
  return retentionHoldsFor((await cookies()).get(SESSION_COOKIE)?.value);
}

/** Erase personal data now, for the Staff member making this request. */
export async function retentionErasureForRequest() {
  return retentionErasureFor((await cookies()).get(SESSION_COOKIE)?.value);
}
