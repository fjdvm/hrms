import { cookies } from "next/headers";
import { employeeImportFor } from "../employee-import/service";
import { SESSION_COOKIE } from "./config";

/** Importing Employees from the template, for the Staff member making this request. */
export async function employeeImportForRequest() {
  return employeeImportFor((await cookies()).get(SESSION_COOKIE)?.value);
}
