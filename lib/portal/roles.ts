import { cookies } from "next/headers";
import { jobRolesFor } from "../job-roles-store";
import { SESSION_COOKIE } from "./config";

/** Job title roles for the Staff member making this request. */
export async function rolesForRequest() {
  return jobRolesFor((await cookies()).get(SESSION_COOKIE)?.value);
}
