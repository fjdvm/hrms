import { expect, it } from "vitest";
import { dashboardLayoutFor, dashboardRange, showsRange } from "@/lib/dashboard";
import { hasRangeSelector } from "@/lib/dashboard-data";
import { buildHeadcountTrend, headcountMonthEnds, type HeadcountCounts } from "@/lib/dashboard-headcount";

const counts = (over: Partial<HeadcountCounts> = {}): HeadcountCounts => ({
  period: { start: "2026-12-01", end: "2026-12-03", phrase: "this month" },
  before: 41, joiners: 5, later: 2,
  months: [["2026-07", 34], ["2026-08", 36], ["2026-09", 38], ["2026-10", 39], ["2026-11", 41], ["2026-12", 46]].map(([month, total]) => ({ month: month as string, total: total as number })),
  ...over,
});

it("Starting is before the range, Ending is Starting plus Joiners, Net is Ending minus Starting, and later starters are named", () => {
  expect(buildHeadcountTrend(counts())).toMatchObject({
    starting: 41, startingNote: "Before 1 Dec", joiners: 5, joinersNote: "Started this month",
    ending: 46, endingNote: "2 starting later", net: 5, headline: "Headcount grew by 5 this month.",
  });
});

it("an empty range holds steady: no joiners, Ending equals Starting, and the headline says it held", () => {
  expect(buildHeadcountTrend(counts({ joiners: 0, later: 0 }))).toMatchObject({
    ending: 41, net: 0, endingNote: "None starting later", headline: "Headcount held at 41 this month.",
  });
});

it("six bars, the last one (the current month) the strong one, each labelled with its month", () => {
  const bars = buildHeadcountTrend(counts())!.bars;
  expect(bars.map((b) => [b.label, b.total, b.current])).toEqual([
    ["Jul", 34, false], ["Aug", 36, false], ["Sep", 38, false], ["Oct", 39, false], ["Nov", 41, false], ["Dec", 46, true],
  ]);
});

it("has no figures, so shows Nothing to show yet, with no Employee records at all", () => {
  expect(buildHeadcountTrend(counts({ before: 0, joiners: 0, later: 0 }))).toBeNull();
  expect(buildHeadcountTrend(undefined)).toBeNull();
});

it("month ends run the last six Manila months, the current one to today", () => {
  expect(headcountMonthEnds(new Date("2026-10-28T12:05:00Z"))).toEqual([
    { month: "2026-05", asOf: "2026-05-31" }, { month: "2026-06", asOf: "2026-06-30" }, { month: "2026-07", asOf: "2026-07-31" },
    { month: "2026-08", asOf: "2026-08-31" }, { month: "2026-09", asOf: "2026-09-30" }, { month: "2026-10", asOf: "2026-10-28" },
  ]);
});

it("month boundaries follow Manila time: 17:00 UTC on 31 Oct is already 1 Nov in Manila", () => {
  const ends = headcountMonthEnds(new Date("2026-10-31T17:00:00Z"));
  expect(ends.at(-1)).toEqual({ month: "2026-11", asOf: "2026-11-01" });
  expect(ends.at(-2)).toEqual({ month: "2026-10", asOf: "2026-10-31" });
  expect(headcountMonthEnds(new Date("2026-10-31T15:59:00Z")).at(-1)).toEqual({ month: "2026-10", asOf: "2026-10-31" });
});

it("rolls the year over and leaves February at its real length", () => {
  const ends = headcountMonthEnds(new Date("2027-03-02T04:00:00Z"));
  expect(ends.map((e) => e.month)).toEqual(["2026-10", "2026-11", "2026-12", "2027-01", "2027-02", "2027-03"]);
  expect(ends.find((e) => e.month === "2027-02")!.asOf).toBe("2027-02-28");
  expect(headcountMonthEnds(new Date("2028-03-02T04:00:00Z")).find((e) => e.month === "2028-02")!.asOf).toBe("2028-02-29");
});

const NOW = new Date("2026-10-28T12:05:00Z");

it("the range selector shows exactly when a hiring Module is held, which is when Headcount Trend follows the range", () => {
  const range = dashboardRange("last-30-days", NOW);
  for (const pages of [
    ["/dashboard", "/employee-information"], ["/dashboard", "/job-postings"], ["/dashboard", "/applicants"], ["/dashboard", "/interviews"],
    ["/dashboard", "/offers"], ["/dashboard", "/employee-information", "/offers"], ["/dashboard", "/training"],
  ]) {
    expect(hasRangeSelector(pages), pages.join(" ")).toBe(showsRange(dashboardLayoutFor(pages, {}, range, NOW)));
  }
});
