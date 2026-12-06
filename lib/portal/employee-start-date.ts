import { cookies } from "next/headers";
import { employeeStartDateFor } from "../employee-start-date";
import { SESSION_COOKIE } from "./config";

/** Changing an Onboarding Employee's start date for the Staff member making this request. */
export async function employeeStartDateForRequest() {
  return employeeStartDateFor((await cookies()).get(SESSION_COOKIE)?.value);
}
