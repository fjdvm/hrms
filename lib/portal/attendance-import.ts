import { cookies } from "next/headers";
import { attendanceImportFor } from "../attendance-import/service";
import { SESSION_COOKIE } from "./config";

/** Importing the scanner's report, for the Staff member making this request. */
export async function attendanceImportForRequest() {
  return attendanceImportFor((await cookies()).get(SESSION_COOKIE)?.value);
}
