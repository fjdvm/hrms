import { cookies } from "next/headers";
import { payrollExportFor } from "../payroll-export/service";
import { SESSION_COOKIE } from "./config";

/** Exporting payroll inputs, for the Staff member making this request. */
export async function payrollExportForRequest() {
  return payrollExportFor((await cookies()).get(SESSION_COOKIE)?.value);
}
