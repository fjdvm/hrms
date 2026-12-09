import { cache } from "react";
import { cookies } from "next/headers";
import { database } from "../database";
import { performanceFor } from "../performance";
import { SESSION_COOKIE } from "./config";
import { requestAccess } from "./staff";

/**
 * One Performance boundary per request, sharing the page's access checker. The shell, the page, the header controls and Top sales each ask for it,
 * and the Portal is then asked about the Performance Module once for the whole load instead of once per caller.
 */
const perRequest = cache(async () => performanceFor((await cookies()).get(SESSION_COOKIE)?.value, database, undefined, undefined, undefined, undefined, await requestAccess()));

/** Performance for the Staff member making this request. */
export async function performanceForRequest() {
  return perRequest();
}
