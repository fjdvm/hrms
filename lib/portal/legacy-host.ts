import { NextResponse, type NextRequest } from "next/server";

import { LOGIN_PATH } from "@/lib/portal/config";

/**
 * Hosts HRMS used to be served on (HRMS_LEGACY_HOSTS, comma-separated). A page read there moves to the
 * same path on HRMS_APP_URL, and so does the sign-in start, so the handoff cookie is set on the host the
 * Portal calls back to. API calls are left alone: the Portal, Careers, the POS and the schedulers may
 * still call an old host, and a redirected POST would break them.
 */
export function legacyHostRedirect(request: NextRequest): NextResponse | null {
  const legacy = (process.env.HRMS_LEGACY_HOSTS ?? "")
    .split(",")
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);
  const appUrl = process.env.HRMS_APP_URL?.replace(/\/$/, "");
  if (legacy.length === 0 || !appUrl) return null;

  const host = (request.headers.get("host") ?? request.nextUrl.host).toLowerCase().replace(/:\d+$/, "");
  if (!legacy.includes(host)) return null;
  if (request.method !== "GET" && request.method !== "HEAD") return null;

  const { pathname, search } = request.nextUrl;
  if (pathname.startsWith("/api/") && pathname !== LOGIN_PATH) return null;

  const target = new URL(`${pathname}${search}`, `${appUrl}/`);
  if (target.hostname.toLowerCase() === host) return null;

  return NextResponse.redirect(target, 308);
}
