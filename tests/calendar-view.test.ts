import { expect, it } from "vitest";
import type { CalendarConflict, CalendarInterview } from "@/lib/applications";
import { agendaGroups, calendarEvents, calendarFilters, calendarHref, calendarState, calendarSubtitle, calendarTitle, conflictMessage, filterInterviews, hasCalendarFilters, interviewPhase, shiftCalendar } from "@/lib/calendar-view";

const NOW = Date.parse("2026-11-12T01:00:00Z"); // Thu 12 Nov 2026, 9 AM Manila

it("defaults to this week in Manila and rejects bad input", () => {
  expect(calendarState({}, NOW)).toEqual({ mode: "week", date: "2026-11-12", interviewerId: undefined, jobPostingId: undefined });
  expect(calendarState({ mode: "year", date: "2026-02-31" }, NOW)).toMatchObject({ mode: "week", date: "2026-11-12" });
  expect(calendarState({ mode: "month", date: "2026-03-05", interviewer: "bea", job: "p1" }, NOW))
    .toEqual({ mode: "month", date: "2026-03-05", interviewerId: "bea", jobPostingId: "p1" });
});

it("moves a weekend Day view to Monday", () => {
  expect(calendarState({ mode: "day", date: "2026-11-14" }).date).toBe("2026-11-16");
  expect(calendarState({ mode: "day", date: "2026-11-15" }).date).toBe("2026-11-16");
});

it("asks for the whole visible range in Manila time", () => {
  expect(calendarFilters({ mode: "week", date: "2026-11-12" })).toEqual({ from: "2026-11-09T00:00:00+08:00", to: "2026-11-16T00:00:00+08:00" });
  expect(calendarFilters({ mode: "day", date: "2026-11-12", interviewerId: "bea" })).toEqual({ from: "2026-11-12T00:00:00+08:00", to: "2026-11-13T00:00:00+08:00", interviewerId: "bea" });
  expect(calendarFilters({ mode: "month", date: "2026-11-12", jobPostingId: "p" })).toMatchObject({ from: "2026-10-26T00:00:00+08:00", to: "2026-12-07T00:00:00+08:00", jobPostingId: "p" });
});

it("steps back and next by the visible unit, skipping weekends in Day", () => {
  expect(shiftCalendar({ mode: "week", date: "2026-11-12" }, 1)).toBe("2026-11-19");
  expect(shiftCalendar({ mode: "month", date: "2026-12-12" }, 1)).toBe("2027-01-01");
  expect(shiftCalendar({ mode: "month", date: "2026-01-12" }, -1)).toBe("2025-12-01");
  expect(shiftCalendar({ mode: "day", date: "2026-11-13" }, 1)).toBe("2026-11-16");
  expect(shiftCalendar({ mode: "day", date: "2026-11-16" }, -1)).toBe("2026-11-13");
});

it("titles and subtitles each view", () => {
  expect(calendarTitle({ mode: "week", date: "2026-11-12" })).toBe("9 – 13 November 2026");
  expect(calendarTitle({ mode: "week", date: "2026-11-02" })).toBe("2 – 6 November 2026");
  expect(calendarTitle({ mode: "week", date: "2026-12-02" })).toBe("30 Nov – 4 Dec 2026");
  expect(calendarTitle({ mode: "day", date: "2026-11-12" })).toBe("Thu, 12 Nov 2026");
  expect(calendarTitle({ mode: "month", date: "2026-11-12" })).toBe("November 2026");
  expect(calendarSubtitle({ mode: "week", date: "2026-11-12" }, 13, 1)).toBe("Week of 9 – 13 November 2026 · 13 interviews · 1 conflict");
  expect(calendarSubtitle({ mode: "week", date: "2026-11-12" }, 1, 0)).toBe("Week of 9 – 13 November 2026 · 1 interview");
});

it("builds short Calendar links", () => {
  expect(calendarHref({ mode: "week", date: "2026-11-12" }, NOW)).toBe("/interviews?view=calendar");
  expect(calendarHref({ mode: "month", date: "2026-12-01", interviewerId: "bea" }, NOW)).toBe("/interviews?view=calendar&mode=month&date=2026-12-01&interviewer=bea");
});

const interview = (id: number, name: string, startsAt: string, endsAt: string) => ({ id, applicantName: name, startsAt: new Date(startsAt), endsAt: new Date(endsAt) }) as CalendarInterview;

it("names a double-booking and marks both Interviews", () => {
  const a = interview(1, "Ella Rivera", "2026-11-12T06:00:00Z", "2026-11-12T07:00:00Z");
  const b = interview(2, "Ben Torres", "2026-11-12T06:30:00Z", "2026-11-12T07:30:00Z");
  const side = (i: CalendarInterview) => ({ interviewId: i.id, applicantName: i.applicantName, startsAt: i.startsAt, endsAt: i.endsAt });
  const conflict: CalendarConflict = { interviewerId: "l", interviewerName: "Liza Bautista", first: side(a), second: side(b) };
  expect(conflictMessage(conflict)).toBe("Liza Bautista is booked twice on Thu, 12 Nov at 2:30 PM (Ella Rivera and Ben Torres).");
  expect(calendarEvents([a, b, interview(3, "Solo", "2026-11-12T02:00:00Z", "2026-11-12T03:00:00Z")], [conflict]).map((e) => e.extendedProps.conflicted)).toEqual([true, true, false]);
  expect(calendarEvents([a], [])[0]).toMatchObject({ start: "2026-11-12T14:00:00.000Z", end: "2026-11-12T15:00:00.000Z" });
});

const item = (id: number, name: string, startsAt: string, over: Partial<CalendarInterview> = {}): CalendarInterview => ({
  id, applicationId: id, applicantName: name, jobPostingId: "p1", jobPostingTitle: "Production Staff", interviewerId: "liza", interviewerName: "Liza Bautista",
  colour: "#2563eb", type: "Online", startsAt: new Date(startsAt), endsAt: new Date(Date.parse(startsAt) + 1800000), meetingLink: null, mapLink: null, place: "",
  applicantEmail: "x@example.test", jobLocation: "Main kitchen", province: null, city: null, address: null, location: "", status: "Scheduled", ...over,
});

it("reads the browser-side filters from the address and drops anything unknown", () => {
  expect(calendarState({ q: "  ella ", type: "online", status: "needs-result" }, NOW)).toMatchObject({ q: "ella", type: "online", status: "needs-result" });
  const bad = calendarState({ q: "   ", type: "phone", status: "late" }, NOW);
  expect(bad.q).toBeUndefined(); expect(bad.type).toBeUndefined(); expect(bad.status).toBeUndefined();
  expect(calendarState({ q: "x".repeat(300) }, NOW).q).toHaveLength(100);
});

it("keeps the browser-side filters in Calendar links", () => {
  expect(calendarHref({ mode: "week", date: "2026-11-12", q: "ella", type: "in-person", status: "finished" }, NOW))
    .toBe("/interviews?view=calendar&q=ella&type=in-person&status=finished");
  expect(calendarHref({ mode: "week", date: "2026-11-12", q: "  " }, NOW)).toBe("/interviews?view=calendar");
});

it("says when any filter is set", () => {
  expect(hasCalendarFilters({ mode: "week", date: "2026-11-12" })).toBe(false);
  expect(hasCalendarFilters({ mode: "week", date: "2026-11-12", type: "online" })).toBe(true);
  expect(hasCalendarFilters({ mode: "week", date: "2026-11-12", interviewerId: "liza" })).toBe(true);
});

it("places an Interview as upcoming, needing a result once started, or finished", () => {
  expect(interviewPhase(item(1, "A", "2026-11-12T02:00:00Z"), NOW)).toBe("upcoming");
  expect(interviewPhase(item(1, "A", "2026-11-12T01:00:00Z"), NOW)).toBe("needs-result");
  expect(interviewPhase(item(1, "A", "2026-11-11T01:00:00Z", { status: "Passed" }), NOW)).toBe("finished");
});

it("filters by search, type and phase together", () => {
  const all = [
    item(1, "Ella Rivera", "2026-11-12T02:00:00Z"),
    item(2, "Ben Torres", "2026-11-11T02:00:00Z", { type: "In person" }),
    item(3, "Ivy Reyes", "2026-11-10T02:00:00Z", { status: "Not passed", jobPostingTitle: "Cashier" }),
  ];
  const names = (filters: Parameters<typeof filterInterviews>[1]) => filterInterviews(all, filters, NOW).map((i) => i.applicantName);
  expect(names({})).toEqual(["Ella Rivera", "Ben Torres", "Ivy Reyes"]);
  expect(names({ q: "CASHIER" })).toEqual(["Ivy Reyes"]);
  expect(names({ q: "liza" })).toHaveLength(3);
  expect(names({ type: "in-person" })).toEqual(["Ben Torres"]);
  expect(names({ type: "online", status: "upcoming" })).toEqual(["Ella Rivera"]);
  expect(names({ status: "needs-result" })).toEqual(["Ben Torres"]);
});

it("groups the agenda by Manila day, earliest first", () => {
  const groups = agendaGroups([
    item(2, "Late", "2026-11-12T08:00:00Z"),
    item(1, "Early", "2026-11-12T01:00:00Z"),
    item(3, "Before midnight UTC", "2026-11-12T17:00:00Z"), // 1 AM Fri 13 Nov in Manila
  ]);
  expect(groups.map((g) => [g.day, g.label, g.interviews.map((i) => i.applicantName)])).toEqual([
    ["2026-11-12", "Thu, 12 Nov", ["Early", "Late"]],
    ["2026-11-13", "Fri, 13 Nov", ["Before midnight UTC"]],
  ]);
});
