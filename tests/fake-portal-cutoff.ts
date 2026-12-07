/**
 * The Portal's access cut-off contract (auth tickets #351, #352), as HRMS sees it: set or replace, and withdraw, found by Account
 * request reference first and work email second. It knows nothing about HRMS internals. Users are the work emails in `portalUserEmails`.
 */
export class FakeCutOffs {
  /** Cut-offs the Portal holds, by lower-cased work email. */
  held: Record<string, { reason: string; cutOffAt: string; requestedBy: string }> = {};
  /** Every call, in order, for assertions. */
  calls: { kind: "cut" | "withdraw"; body: Record<string, unknown> }[] = [];
  /** Answers every call with this status instead of handling it (503 for an outage, 409 for the last Administrator). */
  failWith: number | null = null;
  /** Work emails the Portal treats as a Deleted User. */
  deleted: string[] = [];

  handle(body: Record<string, unknown> | null, kind: "cut" | "withdraw", users: string[], now: Date): Response {
    if (this.failWith) return Response.json({ error: "failed" }, { status: this.failWith });
    this.calls.push({ kind, body: body ?? {} });
    const email = typeof body?.workEmail === "string" ? body.workEmail.toLowerCase() : "";
    if (!email || (kind === "cut" && !["Resigned", "Terminated", "AWOL"].includes(String(body?.reason)))) return Response.json({ error: "invalid-request" }, { status: 400 });
    if (!users.some(user => user.toLowerCase() === email)) return Response.json({ error: "not-found" }, { status: 404 });
    if (this.deleted.includes(email)) return Response.json({ status: "deleted" });
    if (kind === "withdraw") {
      delete this.held[email];
      return Response.json({ status: "active" });
    }
    const asked = typeof body?.cutOffAt === "string" ? new Date(body.cutOffAt) : now;
    const moment = asked > now ? asked : now;
    this.held[email] = { reason: String(body?.reason), cutOffAt: moment.toISOString(), requestedBy: String((body?.requestedBy as { name?: string } | undefined)?.name ?? "") };
    return Response.json({ status: moment > now ? "scheduled" : "disabled", cutOffAt: moment.toISOString() });
  }
}
