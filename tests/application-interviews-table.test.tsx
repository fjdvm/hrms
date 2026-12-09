// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { ApplicationInterviews } from "@/components/hiring/application-interviews";
import type { ApplicationInterview, ApplicationStage } from "@/lib/applications";
import { JUSTIFY_COLUMNS } from "@/components/ui/table";

vi.mock("@/app/(hrms)/applicants/[id]/actions", () => ({ saveInterview: vi.fn(), recordInterviewResult: vi.fn(), interviewerLoads: vi.fn().mockResolvedValue({}) }));

beforeEach(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} }));
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const base = { id: 1, startsAt: new Date("2030-01-15T06:15:00Z"), endsAt: new Date("2030-01-15T07:00:00Z"), type: "In person" as const, interviewerName: "Paolo Garcia", location: "Cainta", interviewerId: "s1", meetingLink: null, mapLink: null, province: null, city: null, address: null, privateNotes: null, score: null, result: null, resultEmailAt: null } satisfies ApplicationInterview;
const longName = "Maria Cristina Dela Cruz-Villanueva y Santiago";
const longPlace = "Branch Cashier training centre, Antipolo City";

function table(interviews: ApplicationInterview[], stage: ApplicationStage = "Interview") {
  render(<ApplicationInterviews applicationId={1} stage={stage} applicantName="Kristine Aquino" applicantEmail="k@example.com" jobTitle="Branch Cashier" location="Cainta" interviewers={[{ id: "s1", name: "Paolo Garcia", colour: "#2563eb" }]} interviews={interviews} />);
  return screen.getByRole("table", { name: "Interviews" });
}

it("keeps the Date, Type, Interviewer, Score, Status and Actions columns in order, spread across the table with no fixed widths", () => {
  const t = table([base]);
  const heads = within(t).getAllByRole("columnheader");
  expect(heads.map((h) => h.textContent)).toEqual(["Date", "Type", "Interviewer", "Score", "Status", "Actions"]);
  expect(heads.some((h) => /\bw-\[/.test(h.className))).toBe(false);
  expect(t.className).not.toContain("table-fixed");
  expect(t.className).toContain(JUSTIFY_COLUMNS);
  expect(t.className).toMatch(/min-w-\[\d+px\]/);
});

it("puts Status and Actions in separate cells, the Actions column flush right as the last column", () => {
  const t = table([{ ...base, interviewerName: longName }]);
  const [row] = within(t).getAllByRole("row").slice(1);
  const cells = within(row).getAllByRole("cell");
  expect(cells).toHaveLength(6);
  expect(within(cells[4]).getByText("Scheduled")).toBeTruthy();
  expect(within(cells[4]).queryByRole("button")).toBeNull();
  expect(within(cells[5]).queryByText("Scheduled")).toBeNull();
  expect(t.className).toContain(JUSTIFY_COLUMNS);
  expect(cells[5].firstElementChild!.className).toContain("justify-end");
});

it("keeps the longest action, Reschedule with Not passed and Passed, on one line", () => {
  const t = table([base]);
  const actions = within(within(t).getAllByRole("row")[1]).getAllByRole("cell")[5];
  const buttons = within(actions).getAllByRole("button").map((b) => b.textContent!.trim());
  expect(buttons).toEqual(["Reschedule", "Not passed", "Passed"]);
  expect(actions.firstElementChild!.className).toContain("whitespace-nowrap");
});

it("truncates a long Type and Interviewer at a cap, with the full text on hover, and never wraps them", () => {
  const t = table([{ ...base, interviewerName: longName, location: `${longPlace} · Room 2` }]);
  const cells = within(within(t).getAllByRole("row")[1]).getAllByRole("cell");
  for (const [cell, full] of [[cells[1], `In person · ${longPlace}`], [cells[2], longName]] as const) {
    expect(cell.firstElementChild!.className).toMatch(/\bmax-w-\[\d+px\]/);
    expect(cell.firstElementChild!.className).toContain("truncate");
    expect(cell.className).not.toContain("whitespace-normal");
    expect(cell.getAttribute("title")).toBe(full);
    expect(cell.textContent).toBe(full);
  }
});

it("shows the other statuses without actions: Completed with its score, and Dropped once the Application has left Interview", () => {
  const done = table([{ ...base, result: "Passed", score: 4 }]);
  const cells = within(within(done).getAllByRole("row")[1]).getAllByRole("cell");
  expect([cells[3].textContent, cells[4].textContent, cells[5].textContent]).toEqual(["4 / 5", "Completed", ""]);
  cleanup();
  const dropped = table([base], "Offer");
  expect(within(within(dropped).getAllByRole("row")[1]).getAllByRole("cell")[4].textContent).toBe("Dropped");
  expect(within(dropped).queryByRole("button")).toBeNull();
});
