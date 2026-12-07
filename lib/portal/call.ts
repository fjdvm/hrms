import { portalConfig } from "./config";

/** One authenticated HRMS → Portal call. `null` means the Portal could not be reached in time. */
export async function call(path: string, method: "GET" | "POST", body?: unknown): Promise<Response | null> {
  const { portalUrl, systemName, systemSecret } = portalConfig();
  try {
    return await fetch(`${portalUrl}${path}`, {
      method,
      headers: {
        authorization: `Basic ${Buffer.from(`${systemName}:${systemSecret}`).toString("base64")}`,
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    return null;
  }
}
