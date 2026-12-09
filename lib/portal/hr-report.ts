import { cookies } from "next/headers";
import { hrReportFor } from "../hr-report/service";
import { signatureStore } from "../hr-report/signature-store";
import { SESSION_COOKIE } from "./config";

/** The HR Report for the Staff member making this request. */
export async function hrReportForRequest() {
  return hrReportFor((await cookies()).get(SESSION_COOKIE)?.value);
}

/** The Saved signature store; the caller finds the Staff key through `hrReportForRequest().staffKey()`, which also checks the role. */
export const signatureStoreForRequest = () => signatureStore();
