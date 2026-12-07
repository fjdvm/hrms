import { cookies } from "next/headers";
import { attendanceFor } from "../attendance-page";
import { SESSION_COOKIE } from "./config";

/** The Attendance page's reads, for the Staff member making this request. */
export async function attendanceForRequest() {
  return attendanceFor((await cookies()).get(SESSION_COOKIE)?.value);
}
