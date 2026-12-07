// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AccessPendingBanner } from "@/components/employees/access-pending-banner";
import { pendingBody, pendingChip, pendingTitle } from "@/lib/access-cutoff-view";
import { needsAttentionRows } from "@/lib/dashboard";

const retryAccessCutoff = vi.fn();
vi.mock("@/app/(hrms)/employee-information/[id]/access-cutoff-actions", () => ({ retryAccessCutoff: (...args: unknown[]) => retryAccessCutoff(...args) }));
beforeEach(() => { retryAccessCutoff.mockResolvedValue({ confirmed: true }); });
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const pending = { kind: "cut" as const, attempts: 3, error: "unavailable", nextAttemptAt: "2026-12-10 10:00:00+00" };
const user = userEvent.setup();

it("reads as Access removal pending, with the Needs attention pill, and never names a pronoun", () => {
  render(<AccessPendingBanner employeeId={7} name="Ellaine Mae Torres" pending={pending} canRetry />);
  expect(screen.getByText("Login access is still active")).toBeTruthy();
  expect(screen.getByText("Needs attention")).toBeTruthy();
  expect(screen.getByText(/The Portal didn't confirm that Ellaine's login was disabled\. HRMS keeps retrying\./)).toBeTruthy();
  expect(pendingChip(pending)).toBe("Access removal pending");
  expect(pendingChip({ kind: "withdraw" })).toBe("Access restore pending");
  expect(pendingTitle({ kind: "withdraw" })).toBe("Login access may still be off");
  expect(pendingBody({ kind: "withdraw" }, "Ellaine")).toContain("login was restored");
  expect(`${pendingBody(pending, "Ellaine")}`).not.toMatch(/\b(he|she|her|his|hers)\b/i);
});

it("resends with Retry now, and says so when the Portal still has not confirmed", async () => {
  retryAccessCutoff.mockResolvedValueOnce({ confirmed: false });
  render(<AccessPendingBanner employeeId={7} name="Ellaine Mae Torres" pending={pending} canRetry />);
  await user.click(screen.getByRole("button", { name: "Retry now" }));
  expect(retryAccessCutoff).toHaveBeenCalledWith(7);
  await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("The Portal still did not confirm. HRMS keeps retrying."));
});

it("offers no Retry now without permission to edit", () => {
  render(<AccessPendingBanner employeeId={7} name="Ellaine Mae Torres" pending={pending} canRetry={false} />);
  expect(screen.queryByRole("button", { name: "Retry now" })).toBeNull();
});

it("adds an Access removal pending line to Needs attention only while one is pending, for holders of Employee Information", () => {
  const counts = { toReview: { count: 0, oldestAppliedAt: null }, toSchedule: { count: 0, topJob: null }, resultsToRecord: 0, offersPastReply: { count: 0, oldestReplyBy: null }, missingDocuments: 0 };
  const rows = (accessPending?: number, pages = ["/employee-information"]) => needsAttentionRows({ needsAttention: { ...counts, ...(accessPending ? { accessPending } : {}) } } as never, new Date("2026-12-10T00:00:00Z"), pages);
  expect(rows()?.rows).toEqual([]);
  expect(rows(2)?.rows).toMatchObject([{ id: "access", title: "Access removal pending", count: 2, muted: false }]);
  expect(rows(2)?.headline).toBe("2 things to do today");
  expect(rows(2, ["/applicants"])?.rows.map((row) => row.id)).not.toContain("access");
});
