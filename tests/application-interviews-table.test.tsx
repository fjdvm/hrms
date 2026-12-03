// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { ApplicationInterviews } from "@/components/hiring/application-interviews";
import type { ApplicationInterview, ApplicationStage } from "@/lib/applications";

vi.mock("@/app/(hrms)/applicants/[id]/actions", () => ({ saveInterview: vi.fn(), recordInterviewResult: vi.fn() }));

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

const widthOf = (el: Element) => Number(/\bw-\[(\d+)px\]/.exec(el.className)?.[1]);

it("keeps the Date, Type, Interviewer, Score, Status and Actions columns in order, each a fixed width that together fit the table", () => {
  const t = table([base]);
  const heads = within(t).getAllByRole("columnheader");
  expect(heads.map((h) => h.textContent)).toEqual(["Date", "Type", "Interviewer", "Score", "Status", "Actions"]);
  heads.forEach((h) => expect(widthOf(h), h.textContent!).toBeGreaterThan(0));
  expect(heads.some((h) => /w-\[\d+%\]/.test(h.className))).toBe(false);
  expect(t.className).toContain("table-fixed");
  expect(heads.reduce((sum, h) => sum + widthOf(h), 0)).toBe(Number(/min-w-\[(\d+)px\]/.exec(t.className)![1]));
});

it("puts Status and Actions in separate cells, the Actions header and cells left-aligned as in the Figma", () => {
  const t = table([{ ...base, interviewerName: longName }]);
  const [row] = within(t).getAllByRole("row").slice(1);
  const cells = within(row).getAllByRole("cell");
  expect(cells).toHaveLength(6);
  expect(within(cells[4]).getByText("Scheduled")).toBeTruthy();
  expect(within(cells[4]).queryByRole("button")).toBeNull();
  expect(within(cells[5]).queryByText("Scheduled")).toBeNull();
  expect(cells[5].className).not.toContain("text-right");
  expect(within(t).getByRole("columnheader", { name: "Actions" }).className).not.toContain("text-right");
});

it("keeps the longest action, Reschedule with Not passed and Passed, on one line in a column wide enough for it", () => {
  const t = table([base]);
  const actions = within(within(t).getAllByRole("row")[1]).getAllByRole("cell")[5];
  const buttons = within(actions).getAllByRole("button").map((b) => b.textContent!.trim());
  expect(buttons).toEqual(["Reschedule", "Not passed", "Passed"]);
  expect(actions.firstElementChild!.className).toContain("whitespace-nowrap");
  expect(widthOf(within(t).getByRole("columnheader", { name: "Actions" }))).toBeGreaterThanOrEqual(300);
  expect(widthOf(within(t).getByRole("columnheader", { name: "Status" }))).toBeGreaterThanOrEqual(96);
});

it("truncates a long Type and Interviewer to their column, with the full text on hover, and never wraps them", () => {
  const t = table([{ ...base, interviewerName: longName, location: `${longPlace} · Room 2` }]);
  const cells = within(within(t).getAllByRole("row")[1]).getAllByRole("cell");
  for (const [cell, full] of [[cells[1], `In person · ${longPlace}`], [cells[2], longName]] as const) {
    expect(cell.className).toContain("truncate");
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
