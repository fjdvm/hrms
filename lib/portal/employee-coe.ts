import { cookies } from "next/headers";
import { employeeCoeFor } from "../employee-coe";
import { SESSION_COOKIE } from "./config";

/** Certificates of employment for the Staff member making this request. */
export async function employeeCoeForRequest() {
  return employeeCoeFor((await cookies()).get(SESSION_COOKIE)?.value);
}
