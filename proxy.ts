import { NextResponse, type NextRequest } from "next/server";
import { devBypassEnabled } from "@/lib/portal/dev-bypass";
import { legacyHostRedirect } from "@/lib/portal/legacy-host";
import { LOGIN_PATH, SESSION_COOKIE } from "@/lib/portal/config";

export function proxy(request: NextRequest) {
  // A page on an old HRMS host moves to the public one first (HRMS_LEGACY_HOSTS).
  const moved = legacyHostRedirect(request);
  if (moved) return moved;

  const { pathname, search } = request.nextUrl;
  // Maintenance routes authenticate their own scheduler bearer token.
  if (pathname === "/api/cron/job-postings" || pathname === "/api/cron/employee-activation") return NextResponse.next();
  // A certificate of employment is opened from the secure link in its email; the link's token is the credential.
  if (pathname.startsWith("/coe/")) return NextResponse.next();
  // Careers calls these as a service (ADR-0002); each route checks the Careers caller key itself.
  if (pathname.startsWith("/api/careers/")) return NextResponse.next();
  // The POS calls these as a service when a store or bazaar changes or a staff member is reassigned; each route checks the POS key (POS_SYNC_KEY) itself.
  if (pathname === "/api/pos/branches/changed" || pathname === "/api/pos/staff/reassigned") return NextResponse.next();
  const returnTo = `${pathname}${search}`;

  if (!devBypassEnabled() && !request.cookies.get(SESSION_COOKIE)?.value) {
    const login = new URL(LOGIN_PATH, request.url);
    login.searchParams.set("returnTo", returnTo);

    return NextResponse.redirect(login);
  }

  const headers = new Headers(request.headers);
  headers.set("x-return-to", returnTo);

  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: ["/((?!_next/|api/portal/|api/notifications(?:/|$)|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2?)$).*)"],
};
