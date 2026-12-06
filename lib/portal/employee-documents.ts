import { cookies } from "next/headers";
import { employeeDocumentsFor } from "../employee-document-replace";
import { SESSION_COOKIE } from "./config";

/** Replacing an Employee's document for the Staff member making this request. */
export async function employeeDocumentsForRequest() {
  return employeeDocumentsFor((await cookies()).get(SESSION_COOKIE)?.value);
}
