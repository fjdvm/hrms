import { cookies } from "next/headers";
import { employeePortalNoticeFor } from "../portal-access-notice";
import { SESSION_COOKIE } from "./config";

/** The Portal access notice and its Dismiss for the Staff member making this request. */
export async function employeePortalNoticeForRequest() {
  return employeePortalNoticeFor((await cookies()).get(SESSION_COOKIE)?.value);
}
