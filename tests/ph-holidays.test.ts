import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HOLIDAY_LIBRARY, holidaysForYear, kindOf, type HolidaySource, type LibraryItem } from "@/lib/ph-holidays";

const item = (date: string, name: string, type: string, extra: Partial<LibraryItem> = {}): LibraryItem => ({ date: `${date} 00:00:00`, name, type, ...extra });
const from = (...items: LibraryItem[]): HolidaySource => () => items;
const rows = (year: number, source?: HolidaySource) => holidaysForYear(year, source).holidays.map((h) => [h.date, h.name, h.kind, ...(h.estimated ? ["estimated"] : [])]);
const real = (year: number, ...names: string[]) => names.map((name) => holidaysForYear(year).holidays.find((h) => h.name === name)?.date);

describe("which library days become holidays, and of which kind", () => {
  it("makes a public day Regular, an optional day Special non-working, and a noted observance Special working", () => {
    expect(kindOf({ name: "Christmas Day", type: "public" })).toBe("Regular");
    expect(kindOf({ name: "Ninoy Aquino Day", type: "optional", note: "Non-working Day" })).toBe("Special non-working");
    expect(kindOf({ name: "Chinese New Year", type: "optional" })).toBe("Special non-working");
    expect(kindOf({ name: "EDSA Revolution Anniversary", type: "observance", note: "Special working day" })).toBe("Special working");
  });

  it("drops Easter Sunday, every other observance and any type it does not know", () => {
    expect(kindOf({ name: "Easter Sunday", type: "public", rule: "easter" })).toBeNull();
    expect(kindOf({ name: "Easter Sunday", type: "public" })).toBeNull();
    expect(kindOf({ name: "Lapu-Lapu Day", type: "observance" })).toBeNull();
    expect(kindOf({ name: "Test", type: "observance", note: "Something else" })).toBeNull();
    expect(kindOf({ name: "Test", type: "bank" })).toBeNull();
    expect(kindOf({ name: "Test", type: "school" })).toBeNull();
  });
});

describe("turning library days into holidays", () => {
  it("uses the names HR and the Figma use, with straight apostrophes, and lets an unknown name through", () => {
    expect(rows(2026, from(
      item("2026-01-01", "New Year’s Day", "public"), item("2026-04-04", "Easter Saturday", "optional", { note: "Non-working Day" }), item("2026-04-09", "Day of Valor", "public"),
      item("2026-05-01", "Labour Day", "public"), item("2026-08-31", "National Heroes’ Day", "public"), item("2026-11-01", "All Saints’ Day", "optional", { note: "Non-working Day" }),
      item("2026-12-08", "Feast of the Immaculate Conception of the Blessed Virgin Mary", "optional", { note: "Non-working Day" }), item("2026-10-10", "A Brand New Day", "public"),
    ))).toEqual([
      ["2026-01-01", "New Year's Day", "Regular"], ["2026-04-04", "Black Saturday", "Special non-working"], ["2026-04-09", "Araw ng Kagitingan", "Regular"],
      ["2026-05-01", "Labor Day", "Regular"], ["2026-08-31", "National Heroes Day", "Regular"], ["2026-10-10", "A Brand New Day", "Regular"],
      ["2026-11-01", "All Saints' Day", "Special non-working"], ["2026-12-08", "Immaculate Conception", "Special non-working"],
    ]);
  });

  it("flags the Eid dates as estimated and no other day, and reads the date when the library adds a time zone", () => {
    const result = holidaysForYear(2026, from(
      { date: "2026-03-20 00:00:00 -0600", name: "End of Ramadan (Eid al-Fitr)", type: "public", rule: "1 Shawwal" },
      { date: "2026-05-27 00:00:00 -0600", name: "Feast of the Sacrifice (Eid al-Adha)", type: "public", rule: "10 Dhu al-Hijjah" },
      item("2026-02-17", "Chinese New Year", "optional", { rule: "chinese 01-0-01" }), item("2026-06-12", "Independence Day", "public", { rule: "Independence Day" }),
    ));
    expect(result.holidays).toEqual([
      { date: "2026-02-17", name: "Chinese New Year", kind: "Special non-working" },
      { date: "2026-03-20", name: "Eid'l Fitr", kind: "Regular", estimated: true },
      { date: "2026-05-27", name: "Eid'l Adha", kind: "Regular", estimated: true },
      { date: "2026-06-12", name: "Independence Day", kind: "Regular" },
    ]);
  });

  it("returns the holidays in date order whatever order the library gives them", () => {
    const result = holidaysForYear(2026, from(item("2026-12-25", "Christmas Day", "public"), item("2026-01-01", "New Year's Day", "public"), item("2026-06-12", "Independence Day", "public")));
    expect(result.holidays.map((h) => h.date)).toEqual(["2026-01-01", "2026-06-12", "2026-12-25"]);
  });

  it("counts the same name on the same date once", () => {
    expect(holidaysForYear(2026, from(item("2026-12-25", "Christmas Day", "public"), item("2026-12-25", "Christmas Day", "public"))).holidays).toHaveLength(1);
  });
});

describe("two holidays on one date", () => {
  it("keeps the Regular one and returns the other name as a note", () => {
    expect(holidaysForYear(2026, from(item("2026-05-01", "Test Day", "optional"), item("2026-05-01", "Labour Day", "public"))).holidays)
      .toEqual([{ date: "2026-05-01", name: "Labor Day", kind: "Regular", notes: "Also: Test Day (Special non-working)" }]);
  });

  it("keeps Special non-working over Special working", () => {
    expect(holidaysForYear(2026, from(item("2026-03-02", "Working Day", "observance", { note: "Special working day" }), item("2026-03-02", "Off Day", "optional"))).holidays)
      .toEqual([{ date: "2026-03-02", name: "Off Day", kind: "Special non-working", notes: "Also: Working Day (Special working)" }]);
  });

  it("keeps the name that comes first alphabetically between two of the same kind, and lists all the others", () => {
    expect(holidaysForYear(2026, from(item("2026-04-09", "Maundy Thursday", "public"), item("2026-04-09", "Day of Valor", "public"), item("2026-04-09", "Zeta Day", "public"))).holidays)
      .toEqual([{ date: "2026-04-09", name: "Araw ng Kagitingan", kind: "Regular", notes: "Also: Maundy Thursday (Regular); Zeta Day (Regular)" }]);
  });
});

describe("bad input and purity", () => {
  it("refuses a year that is not a whole year the library covers", () => {
    for (const year of [2026.5, Number.NaN, 1900, 2101, -3]) expect(() => holidaysForYear(year, from())).toThrow(RangeError);
  });

  it("gives the same answer every time and never changes what the library hands it", () => {
    const given = Object.freeze([Object.freeze(item("2026-12-25", "Christmas Day", "public")), Object.freeze(item("2026-01-01", "New Year's Day", "public"))]);
    expect(holidaysForYear(2026, () => given)).toEqual(holidaysForYear(2026, () => given));
  });
});

describe("the real library, cross-checked against dates worked out by hand", () => {
  it("has the 15 holidays the law fixes for 2026, with their kinds", () => {
    expect(rows(2026)).toEqual(expect.arrayContaining([
      ["2026-01-01", "New Year's Day", "Regular"], ["2026-04-02", "Maundy Thursday", "Regular"], ["2026-04-03", "Good Friday", "Regular"], ["2026-04-04", "Black Saturday", "Special non-working"],
      ["2026-04-09", "Araw ng Kagitingan", "Regular"], ["2026-05-01", "Labor Day", "Regular"], ["2026-06-12", "Independence Day", "Regular"], ["2026-08-21", "Ninoy Aquino Day", "Special non-working"],
      ["2026-08-31", "National Heroes Day", "Regular"], ["2026-11-01", "All Saints' Day", "Special non-working"], ["2026-11-30", "Bonifacio Day", "Regular"],
      ["2026-12-08", "Immaculate Conception", "Special non-working"], ["2026-12-25", "Christmas Day", "Regular"], ["2026-12-30", "Rizal Day", "Regular"], ["2026-12-31", "New Year's Eve", "Special non-working"],
    ]));
  });

  it("keeps the fixed dates on the same day every year", () => {
    for (const year of [2025, 2027, 2028, 2031]) {
      expect(real(year, "New Year's Day", "Araw ng Kagitingan", "Labor Day", "Independence Day", "Ninoy Aquino Day", "All Saints' Day", "Bonifacio Day", "Immaculate Conception", "Christmas Day", "Rizal Day", "New Year's Eve"))
        .toEqual([`${year}-01-01`, `${year}-04-09`, `${year}-05-01`, `${year}-06-12`, `${year}-08-21`, `${year}-11-01`, `${year}-11-30`, `${year}-12-08`, `${year}-12-25`, `${year}-12-30`, `${year}-12-31`]);
    }
  });

  it("puts National Heroes Day on the last Monday of August, including the earliest (25th) and latest (31st) it can be", () => {
    expect(real(2024, "National Heroes Day")).toEqual(["2024-08-26"]);
    expect(real(2025, "National Heroes Day")).toEqual(["2025-08-25"]);
    expect(real(2026, "National Heroes Day")).toEqual(["2026-08-31"]);
    expect(real(2027, "National Heroes Day")).toEqual(["2027-08-30"]);
  });

  it("puts Holy Week on the Thursday, Friday and Saturday before Easter, for early, ordinary and late Easters", () => {
    const week = (year: number) => real(year, "Maundy Thursday", "Good Friday", "Black Saturday");
    expect(week(2008)).toEqual(["2008-03-20", "2008-03-21", "2008-03-22"]); // Easter March 23
    expect(week(2024)).toEqual(["2024-03-28", "2024-03-29", "2024-03-30"]); // Easter March 31
    expect(week(2025)).toEqual(["2025-04-17", "2025-04-18", "2025-04-19"]); // Easter April 20
    expect(week(2026)).toEqual(["2026-04-02", "2026-04-03", "2026-04-04"]); // Easter April 5
    expect(week(2027)).toEqual(["2027-03-25", "2027-03-26", "2027-03-27"]); // Easter March 28
    expect(week(2038)).toEqual(["2038-04-22", "2038-04-23", "2038-04-24"]); // Easter April 25
  });

  it("keeps Araw ng Kagitingan on 2020-04-09, when Maundy Thursday falls on it too, and notes the other", () => {
    expect(holidaysForYear(2020).holidays.filter((h) => h.date === "2020-04-09")).toEqual([{ date: "2020-04-09", name: "Araw ng Kagitingan", kind: "Regular", notes: "Also: Maundy Thursday (Regular)" }]);
  });

  it("does not list Easter Sunday or an observance day", () => {
    const names = holidaysForYear(2026).holidays.map((h) => h.name);
    expect(names).not.toContain("Easter Sunday");
    expect(names).not.toContain("Lapu-Lapu Day");
    expect(names).not.toContain("Constitution Day");
  });
});

/**
 * The full 2026 and 2027 lists, written out. When the library is updated and its Philippine data changes, one of these fails and the diff shows
 * exactly which day moved, appeared or went: a person reviews it in the pull request that bumps the version, and updates the list here.
 */
describe("the pinned lists for this year and next", () => {
  it("2026", () => {
    expect(rows(2026)).toEqual([
      ["2026-01-01", "New Year's Day", "Regular"], ["2026-02-17", "Chinese New Year", "Special non-working"], ["2026-02-25", "EDSA Revolution Anniversary", "Special working"],
      ["2026-03-20", "Eid'l Fitr", "Regular", "estimated"], ["2026-04-02", "Maundy Thursday", "Regular"], ["2026-04-03", "Good Friday", "Regular"], ["2026-04-04", "Black Saturday", "Special non-working"],
      ["2026-04-09", "Araw ng Kagitingan", "Regular"], ["2026-05-01", "Labor Day", "Regular"], ["2026-05-27", "Eid'l Adha", "Regular", "estimated"], ["2026-06-12", "Independence Day", "Regular"],
      ["2026-08-21", "Ninoy Aquino Day", "Special non-working"], ["2026-08-31", "National Heroes Day", "Regular"], ["2026-11-01", "All Saints' Day", "Special non-working"],
      ["2026-11-02", "All Souls' Day", "Special non-working"], ["2026-11-30", "Bonifacio Day", "Regular"], ["2026-12-08", "Immaculate Conception", "Special non-working"],
      ["2026-12-24", "Christmas Eve", "Special non-working"], ["2026-12-25", "Christmas Day", "Regular"], ["2026-12-30", "Rizal Day", "Regular"], ["2026-12-31", "New Year's Eve", "Special non-working"],
    ]);
  });

  it("2027", () => {
    expect(rows(2027)).toEqual([
      ["2027-01-01", "New Year's Day", "Regular"], ["2027-02-06", "Chinese New Year", "Special non-working"], ["2027-02-25", "EDSA Revolution Anniversary", "Special working"],
      ["2027-03-09", "Eid'l Fitr", "Regular", "estimated"], ["2027-03-25", "Maundy Thursday", "Regular"], ["2027-03-26", "Good Friday", "Regular"], ["2027-03-27", "Black Saturday", "Special non-working"],
      ["2027-04-09", "Araw ng Kagitingan", "Regular"], ["2027-05-01", "Labor Day", "Regular"], ["2027-05-16", "Eid'l Adha", "Regular", "estimated"], ["2027-06-12", "Independence Day", "Regular"],
      ["2027-08-21", "Ninoy Aquino Day", "Special non-working"], ["2027-08-30", "National Heroes Day", "Regular"], ["2027-11-01", "All Saints' Day", "Special non-working"],
      ["2027-11-02", "All Souls' Day", "Special non-working"], ["2027-11-30", "Bonifacio Day", "Regular"], ["2027-12-08", "Immaculate Conception", "Special non-working"],
      ["2027-12-24", "Christmas Eve", "Special non-working"], ["2027-12-25", "Christmas Day", "Regular"], ["2027-12-30", "Rizal Day", "Regular"], ["2027-12-31", "New Year's Eve", "Special non-working"],
    ]);
  });
});

describe("the library version", () => {
  it("is the exported one, the installed one and the one pinned in package.json, so a bump forces a review of the lists above", () => {
    const installed = JSON.parse(readFileSync(new URL("../node_modules/date-holidays/package.json", import.meta.url), "utf8")).version;
    const pinned = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).dependencies["date-holidays"];
    expect(HOLIDAY_LIBRARY.name).toBe("date-holidays");
    expect(pinned).toBe(HOLIDAY_LIBRARY.version); // exact, no ^ or ~
    expect(installed).toBe(HOLIDAY_LIBRARY.version);
  });
});
