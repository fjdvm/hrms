import { expect, it } from "vitest";
import { moveLabel, shiftedProbationEnd, startDateChangeProblem, startDateEmail } from "@/lib/start-date-change";
import { changedTimes, changeStamp, changesLabel, entryContext, originalNote } from "@/lib/start-date-view";

const current = { startDate: "2026-11-10", status: "Onboarding" };
const valid = { newStartDate: "2026-11-17", remark: "Training batch moved.", emailApplicant: true };

it("moves the probation end by exactly the same number of days, later or earlier, across month and year ends", () => {
  expect(shiftedProbationEnd("2026-11-10", "2026-11-17", "2027-05-10")).toBe("2027-05-17");
  expect(shiftedProbationEnd("2026-11-10", "2026-11-05", "2027-05-10")).toBe("2027-05-05");
  expect(shiftedProbationEnd("2026-12-28", "2027-01-04", "2027-06-28")).toBe("2027-07-05");
  expect(shiftedProbationEnd("2026-11-10", "2026-12-10", "2027-02-28")).toBe("2027-03-30");
  expect(shiftedProbationEnd("2026-11-10", "2026-11-17", null)).toBeNull();
});

it("says how far the date moves, and nothing while it has not moved", () => {
  expect(moveLabel("2026-11-10", "2026-11-17")).toBe("Moves 7 days later.");
  expect(moveLabel("2026-11-10", "2026-11-09")).toBe("Moves 1 day earlier.");
  expect(moveLabel("2026-11-10", "2026-11-10")).toBe("");
  expect(moveLabel("2026-11-10", "")).toBe("");
});

it("accepts a later or an earlier date, today included, with a remark", () => {
  expect(startDateChangeProblem(valid, current, "2026-11-01")).toBeUndefined();
  expect(startDateChangeProblem({ ...valid, newStartDate: "2026-11-05" }, current, "2026-11-05")).toBeUndefined();
});

it("refuses a locked status, a missing, unchanged or impossible date, and a missing or unsaveable remark, but allows a past date", () => {
  expect(startDateChangeProblem(valid, { ...current, status: "Probationary" }, "2026-11-01")).toMatch(/only be changed while the Employee is Onboarding/);
  expect(startDateChangeProblem({ ...valid, newStartDate: "" }, current, "2026-11-01")).toBe("Choose the new start date.");
  expect(startDateChangeProblem({ ...valid, newStartDate: "2026-02-30" }, current, "2026-11-01")).toBe("Choose the new start date.");
  expect(startDateChangeProblem({ ...valid, newStartDate: "2026-11-10" }, current, "2026-11-01")).toMatch(/other than the current/);
  expect(startDateChangeProblem(valid, current, "2026-11-18")).toBeUndefined();
  expect(startDateChangeProblem({ ...valid, remark: "  " }, current, "2026-11-01")).toBe("Write the reason for the change.");
  expect(startDateChangeProblem({ ...valid, remark: "bad\u0007text" }, current, "2026-11-01")).toMatch(/can't be saved/);
  expect(startDateChangeProblem({ ...valid, remark: "x".repeat(301) }, current, "2026-11-01")).toMatch(/under 300/);
  expect(startDateChangeProblem({ ...valid, emailApplicant: undefined }, current, "2026-11-01")).toMatch(/email/);
  expect(startDateChangeProblem(null, current, "2026-11-01")).toBe("Choose the new start date.");
});

it("emails the new date only, never the remark", () => {
  const { title, body } = startDateEmail({ applicantName: "Maria Santos", role: "Cashier", newStartDate: "2026-11-17" });
  expect(title).toBe("Your Cashier start date has changed");
  expect(body).toContain("17 Nov 2026");
  expect(body).not.toMatch(/Training|remark|probation/i);
});

it("reads the history the way the dialog shows it", () => {
  const base = { id: "1", startDate: "2026-11-17", previousStartDate: "2026-11-10", probationEnd: "2027-05-17", remark: "r", proofFileName: null, proofUrl: null, actorName: "Ada", occurredAt: "2026-12-05 06:14:00+00", current: true, original: false };
  expect(entryContext(base)).toBe("from 10 Nov · probation ends 17 May 2027");
  expect(entryContext({ ...base, probationEnd: null })).toBe("from 10 Nov");
  const original = { ...base, id: "original", previousStartDate: null, probationEnd: null, original: true, occurredAt: "2026-10-29 03:00:00+00" };
  expect(entryContext(original)).toBe("Original start date, from the accepted offer");
  expect(originalNote(original)).toBe("Offer accepted 29 Oct 2026.");
  expect(changeStamp(base.occurredAt)).toBe("5 Dec 2026, 2:14 PM");
  expect([changesLabel(1), changesLabel(2), changedTimes(0), changedTimes(1)]).toEqual(["1 change", "2 changes", "Changed 0 times so far", "Changed 1 time so far"]);
});
