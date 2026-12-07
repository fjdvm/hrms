import { cookies } from "next/headers";
import { previousEmployeeFor } from "../previous-employee";
import { SESSION_COOKIE } from "./config";

/** The previous employee flag for the Staff member making this request. */
export async function previousEmployeeForRequest() {
  return previousEmployeeFor((await cookies()).get(SESSION_COOKIE)?.value);
}
