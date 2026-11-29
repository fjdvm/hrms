import { describe, expect, it } from "vitest";
import { YEARLY_LISTS } from "@/lib/ph-holidays-data";
import { checkYearlyList, easterSunday, holidaysForYear, type YearlyLists } from "@/lib/ph-holidays";

const on = (year: number, name: string, lists: YearlyLists = {}) => holidaysForYear(year, lists).holidays.find((h) => h.name === name);
const dates = (year: number, ...names: string[]) => names.map((name) => on(year, name)?.date);

describe("Easter Sunday", () => {
  it("is right for years worked out by hand, from the earliest to the latest dates it can fall on", () => {
    expect(easterSunday(2000)).toBe("2000-04-23");
    expect(easterSunday(2008)).toBe("2008-03-23"); // early: March 23
    expect(easterSunday(2020)).toBe("2020-04-12");
    expect(easterSunday(2024)).toBe("2024-03-31");
    expect(easterSunday(2025)).toBe("2025-04-20");
    expect(easterSunday(2026)).toBe("2026-04-05");
    expect(easterSunday(2027)).toBe("2027-03-28");
    expect(easterSunday(2038)).toBe("2038-04-25"); // late: April 25
  });
});

describe("the holidays the law fixes", () => {
  it("lists all fifteen for 2026, in date order, with their kind", () => {
    expect(holidaysForYear(2026, {}).holidays.map((h) => [h.date, h.name, h.kind])).toEqual([
      ["2026-01-01", "New Year's Day", "Regular"],
      ["2026-04-02", "Maundy Thursday", "Regular"],
      ["2026-04-03", "Good Friday", "Regular"],
      ["2026-04-04", "Black Saturday", "Special non-working"],
      ["2026-04-09", "Araw ng Kagitingan", "Regular"],
      ["2026-05-01", "Labor Day", "Regular"],
      ["2026-06-12", "Independence Day", "Regular"],
      ["2026-08-21", "Ninoy Aquino Day", "Special non-working"],
      ["2026-08-31", "National Heroes Day", "Regular"],
      ["2026-11-01", "All Saints' Day", "Special non-working"],
      ["2026-11-30", "Bonifacio Day", "Regular"],
      ["2026-12-08", "Immaculate Conception", "Special non-working"],
      ["2026-12-25", "Christmas Day", "Regular"],
      ["2026-12-30", "Rizal Day", "Regular"],
      ["2026-12-31", "New Year's Eve", "Special non-working"],
    ]);
  });

  it("keeps the fixed dates on the same day every year", () => {
    for (const year of [2025, 2027, 2028, 2031]) {
      expect(dates(year, "New Year's Day", "Araw ng Kagitingan", "Labor Day", "Independence Day", "Ninoy Aquino Day", "All Saints' Day", "Bonifacio Day", "Immaculate Conception", "Christmas Day", "Rizal Day", "New Year's Eve"))
        .toEqual([`${year}-01-01`, `${year}-04-09`, `${year}-05-01`, `${year}-06-12`, `${year}-08-21`, `${year}-11-01`, `${year}-11-30`, `${year}-12-08`, `${year}-12-25`, `${year}-12-30`, `${year}-12-31`]);
    }
  });
});

describe("National Heroes Day, the last Monday of August", () => {
  it("is the last Monday for years worked out by hand, including the earliest (25th) and latest (31st) it can be", () => {
    expect(on(2024, "National Heroes Day")?.date).toBe("2024-08-26");
    expect(on(2025, "National Heroes Day")?.date).toBe("2025-08-25"); // August 31 is a Sunday
    expect(on(2026, "National Heroes Day")?.date).toBe("2026-08-31"); // August 31 is itself a Monday
    expect(on(2027, "National Heroes Day")?.date).toBe("2027-08-30");
  });
});

describe("Holy Week, from the date of Easter", () => {
  it("falls on the Thursday, Friday and Saturday before Easter, for early, ordinary and late Easters", () => {
    const week = (year: number) => dates(year, "Maundy Thursday", "Good Friday", "Black Saturday");
    expect(week(2008)).toEqual(["2008-03-20", "2008-03-21", "2008-03-22"]); // Easter March 23
    expect(week(2024)).toEqual(["2024-03-28", "2024-03-29", "2024-03-30"]); // Easter March 31
    expect(week(2025)).toEqual(["2025-04-17", "2025-04-18", "2025-04-19"]); // Easter April 20
    expect(week(2026)).toEqual(["2026-04-02", "2026-04-03", "2026-04-04"]); // Easter April 5
    expect(week(2027)).toEqual(["2027-03-25", "2027-03-26", "2027-03-27"]); // Easter March 28
    expect(week(2038)).toEqual(["2038-04-22", "2038-04-23", "2038-04-24"]); // Easter April 25
  });

  it("makes Maundy Thursday and Good Friday Regular and Black Saturday Special non-working", () => {
    expect(on(2026, "Maundy Thursday")?.kind).toBe("Regular");
    expect(on(2026, "Good Friday")?.kind).toBe("Regular");
    expect(on(2026, "Black Saturday")?.kind).toBe("Special non-working");
  });
});

describe("the yearly list", () => {
  const list: YearlyLists = {
    2026: [
      { date: "2026-12-24", name: "Test Eve", kind: "Special non-working", source: "test data" },
      { date: "2026-03-20", name: "Test Eid", kind: "Regular", source: "test data" },
      { date: "2026-02-25", name: "Test Anniversary", kind: "Special working", source: "test data" },
    ],
  };

  it("is merged with the computed dates in date order, and the year is marked published", () => {
    const result = holidaysForYear(2026, list);
    expect(result.listPublished).toBe(true);
    expect(result.holidays).toHaveLength(18);
    expect(result.holidays.map((h) => h.date)).toEqual([...result.holidays.map((h) => h.date)].sort());
    expect(on(2026, "Test Eid", list)).toMatchObject({ date: "2026-03-20", kind: "Regular" });
    expect(on(2026, "Test Eve", list)).toMatchObject({ date: "2026-12-24", kind: "Special non-working" });
  });

  it("keeps a Special working day as such", () => {
    expect(on(2026, "Test Anniversary", list)?.kind).toBe("Special working");
  });

  it("returns only the computed dates for a year with no list, and says the list is not published", () => {
    const result = holidaysForYear(2027, list);
    expect(result.listPublished).toBe(false);
    expect(result.holidays).toHaveLength(15);
  });

  it("treats a year with an empty list as published with nothing extra", () => {
    const result = holidaysForYear(2026, { 2026: [] });
    expect(result.listPublished).toBe(true);
    expect(result.holidays).toHaveLength(15);
  });

  it("lets a listed entry replace the computed one with the same date and name", () => {
    const replaced: YearlyLists = { 2026: [{ date: "2026-08-21", name: "Ninoy Aquino Day", kind: "Special working", source: "test data" }] };
    const result = holidaysForYear(2026, replaced);
    expect(result.holidays.filter((h) => h.name === "Ninoy Aquino Day")).toEqual([{ date: "2026-08-21", name: "Ninoy Aquino Day", kind: "Special working" }]);
    expect(result.holidays).toHaveLength(15);
  });
});

describe("two holidays on one date", () => {
  it("keeps the Regular one and returns the other name as a note", () => {
    const lists: YearlyLists = { 2026: [{ date: "2026-05-01", name: "Test Day", kind: "Special non-working", source: "test data" }] };
    const labor = holidaysForYear(2026, lists).holidays.filter((h) => h.date === "2026-05-01");
    expect(labor).toEqual([{ date: "2026-05-01", name: "Labor Day", kind: "Regular", notes: "Also: Test Day (Special non-working)" }]);
  });

  it("keeps Special non-working over Special working", () => {
    const lists: YearlyLists = { 2026: [
      { date: "2026-03-02", name: "Working Day", kind: "Special working", source: "test data" },
      { date: "2026-03-02", name: "Off Day", kind: "Special non-working", source: "test data" },
    ] };
    expect(holidaysForYear(2026, lists).holidays.filter((h) => h.date === "2026-03-02")).toEqual([{ date: "2026-03-02", name: "Off Day", kind: "Special non-working", notes: "Also: Working Day (Special working)" }]);
  });

  it("keeps the fixed-date holiday when it falls on Maundy Thursday (2020, April 9) and notes the other", () => {
    const april9 = holidaysForYear(2020, {}).holidays.filter((h) => h.date === "2020-04-09");
    expect(april9).toEqual([{ date: "2020-04-09", name: "Araw ng Kagitingan", kind: "Regular", notes: "Also: Maundy Thursday (Regular)" }]);
  });
});

describe("bad input", () => {
  it("refuses a year that is not a whole year the calendar rules cover", () => {
    for (const year of [2026.5, Number.NaN, 1500, 10000, -3]) expect(() => holidaysForYear(year, {})).toThrow(RangeError);
  });

  it("refuses a listed entry with a date outside its year, an invalid date, an unknown kind, an empty name or a repeat", () => {
    const entry = { date: "2026-03-20", name: "Test Eid", kind: "Regular" as const, source: "test data" };
    expect(() => holidaysForYear(2026, { 2026: [{ ...entry, date: "2027-03-20" }] })).toThrow(/outside 2026/);
    expect(() => holidaysForYear(2026, { 2026: [{ ...entry, date: "2026-02-30" }] })).toThrow(/not a date/i);
    expect(() => holidaysForYear(2026, { 2026: [{ ...entry, kind: "Holiday" as never }] })).toThrow(/kind/);
    expect(() => holidaysForYear(2026, { 2026: [{ ...entry, name: "  " }] })).toThrow(/name/);
    expect(() => holidaysForYear(2026, { 2026: [entry, { ...entry }] })).toThrow(/twice/);
    expect(() => holidaysForYear(2026, { 2026: [{ ...entry, source: "" }] })).toThrow(/source/);
  });
});

describe("purity and the bundled list", () => {
  it("gives the same answer every time and never changes the list it is given", () => {
    const lists = Object.freeze({ 2026: Object.freeze([Object.freeze({ date: "2026-03-20", name: "Test Eid", kind: "Regular" as const, source: "test data" })]) }) as YearlyLists;
    expect(holidaysForYear(2026, lists)).toEqual(holidaysForYear(2026, lists));
  });

  it("has a bundled list whose every entry is valid", () => {
    expect(() => checkYearlyList(YEARLY_LISTS)).not.toThrow();
  });

  it("uses the bundled list when none is given", () => {
    for (const year of Object.keys(YEARLY_LISTS).map(Number)) expect(holidaysForYear(year).listPublished).toBe(true);
    expect(holidaysForYear(1999).listPublished).toBe(false);
  });
});
