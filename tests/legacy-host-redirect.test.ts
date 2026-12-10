import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET as login } from "@/app/api/portal/login/route";
import { legacyHostRedirect } from "@/lib/portal/legacy-host";
import { proxy } from "@/proxy";

const NEW_URL = "https://hrms.brenraphaels.tech";
const OLD_HOST = "hrms.buildwrite.me";

function request(path: string, host: string, method = "GET") {
  return new NextRequest(`https://${host}${path}`, { method, headers: { host } });
}

beforeEach(() => {
  vi.stubEnv("HRMS_APP_URL", `${NEW_URL}/`);
  vi.stubEnv("HRMS_LEGACY_HOSTS", ` ${OLD_HOST.toUpperCase()} , hrms-arae.vercel.app`);
  vi.stubEnv("PORTAL_URL", "https://portal.brenraphaels.tech");
  vi.stubEnv("PORTAL_SYSTEM_SECRET", "secret");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("legacy host redirect", () => {
  it("moves a page on the old host to the same path and query on the public origin", () => {
    const response = legacyHostRedirect(request("/employees?status=regular", OLD_HOST));

    expect(response?.status).toBe(308);
    expect(response?.headers.get("location")).toBe(`${NEW_URL}/employees?status=regular`);
  });

  it("moves every listed old host and ignores a port", () => {
    expect(legacyHostRedirect(request("/", "hrms-arae.vercel.app"))?.status).toBe(308);
    expect(legacyHostRedirect(request("/", `${OLD_HOST}:443`))?.status).toBe(308);
  });

  it("leaves the public host and unknown hosts alone", () => {
    expect(legacyHostRedirect(request("/employees", "hrms.brenraphaels.tech"))).toBeNull();
    expect(legacyHostRedirect(request("/", "hrms-p74v-abc.vercel.app"))).toBeNull();
  });

  it("never moves API calls, so the Portal, Careers and POS keep calling the old host", () => {
    expect(legacyHostRedirect(request("/api/portal/callback?code=c&state=s", OLD_HOST))).toBeNull();
    expect(legacyHostRedirect(request("/api/portal/account-requests/status", OLD_HOST, "POST"))).toBeNull();
    expect(legacyHostRedirect(request("/api/careers/applications", OLD_HOST, "POST"))).toBeNull();
    expect(legacyHostRedirect(request("/api/pos/branches/changed", OLD_HOST, "POST"))).toBeNull();
  });

  it("moves the sign-in start, so the handoff cookie and the Portal callback share one host", () => {
    expect(legacyHostRedirect(request("/api/portal/login?returnTo=%2Femployees", OLD_HOST))?.headers.get("location")).toBe(
      `${NEW_URL}/api/portal/login?returnTo=%2Femployees`,
    );
  });

  it("moves certificate links from emails already sent", () => {
    expect(legacyHostRedirect(request("/coe/token-123", OLD_HOST))?.headers.get("location")).toBe(`${NEW_URL}/coe/token-123`);
  });

  it("moves only reads: a form post on the old host is left alone", () => {
    expect(legacyHostRedirect(request("/employees", OLD_HOST, "POST"))).toBeNull();
    expect(legacyHostRedirect(request("/employees", OLD_HOST, "HEAD"))?.status).toBe(308);
  });

  it("does nothing when no legacy host is configured", () => {
    vi.stubEnv("HRMS_LEGACY_HOSTS", "");
    expect(legacyHostRedirect(request("/", OLD_HOST))).toBeNull();
  });

  it("never redirects to itself when the public origin is also listed as legacy", () => {
    vi.stubEnv("HRMS_LEGACY_HOSTS", "hrms.brenraphaels.tech");
    expect(legacyHostRedirect(request("/", "hrms.brenraphaels.tech"))).toBeNull();
  });

  it("is applied by the proxy before the session check", () => {
    const response = proxy(request("/employees", OLD_HOST));

    expect(response.status).toBe(308);
    expect(response.headers.get("location")).toBe(`${NEW_URL}/employees`);
  });

  it("is applied by the login route, which the proxy does not cover", () => {
    const response = login(request("/api/portal/login?returnTo=%2F", OLD_HOST));

    expect(response.status).toBe(308);
    expect(response.headers.get("location")).toBe(`${NEW_URL}/api/portal/login?returnTo=%2F`);
    expect(response.cookies.getAll()).toEqual([]);
  });

  it("still starts the handoff on the public host", () => {
    const response = login(request("/api/portal/login?returnTo=%2F", "hrms.brenraphaels.tech"));

    expect(response.headers.get("location")).toMatch(/^https:\/\/portal\.brenraphaels\.tech\/api\/integrations\/authorize\?/);
    expect(new URL(response.headers.get("location")!).searchParams.get("redirect_uri")).toBe(`${NEW_URL}/api/portal/callback`);
  });
});
