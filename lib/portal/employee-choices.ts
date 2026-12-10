import { cookies } from "next/headers";
import { employeeChoicesFor } from "../employee-choices";
import { SESSION_COOKIE } from "./config";

export async function employeeChoicesForRequest() {
  return employeeChoicesFor((await cookies()).get(SESSION_COOKIE)?.value);
}
