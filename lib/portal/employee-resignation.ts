import { cookies } from "next/headers";
import { employeeResignationFor } from "../employee-resignation";
import { SESSION_COOKIE } from "./config";

/** Recording, changing and cancelling a resignation for the Staff member making this request. */
export async function employeeResignationForRequest() {
  return employeeResignationFor((await cookies()).get(SESSION_COOKIE)?.value);
}
