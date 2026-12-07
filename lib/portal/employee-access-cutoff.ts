import { cookies } from "next/headers";
import { employeeAccessCutoffFor } from "../employee-access-cutoff";
import { SESSION_COOKIE } from "./config";

/** The unconfirmed access cut-off and Retry now for the Staff member making this request. */
export async function employeeAccessCutoffForRequest() {
  return employeeAccessCutoffFor((await cookies()).get(SESSION_COOKIE)?.value);
}
