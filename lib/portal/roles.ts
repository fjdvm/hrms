import { cookies } from "next/headers";
import { employeeRolesFor, jobRolesFor } from "../job-roles-store";
import { SESSION_COOKIE } from "./config";

/** Job title roles for the Staff member making this request. */
export async function rolesForRequest() {
  return jobRolesFor((await cookies()).get(SESSION_COOKIE)?.value);
}

/** The same Role choices for the Employee Information Module. */
export async function employeeRolesForRequest() {
  return employeeRolesFor((await cookies()).get(SESSION_COOKIE)?.value);
}
