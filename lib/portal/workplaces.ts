import { cookies } from "next/headers";
import { workplacesFor } from "../workplaces/service";
import { SESSION_COOKIE } from "./config";

/** The Workplaces boundary for the Staff member making this request. */
export async function workplacesForRequest() {
  return workplacesFor((await cookies()).get(SESSION_COOKIE)?.value);
}
