import { describe, expect, it } from "vitest";
import { KIND_HELP, STILL_SCHEDULED, calendarSourceLine, calendarTypeText, isSpecialWorking, seededNote } from "@/lib/company-calendar-view";

const manual = { source: "manual" as const, estimated: false, addedOn: "2026-11-10", addedByName: "Ada Okafor" };

describe("the Type column", () => {
  it("reads 'Holiday · kind' for a Holiday and the type alone for a Closure and Other", () => {
    expect(calendarTypeText({ type: "Holiday", kind: "Regular" })).toBe("Holiday · Regular");
    expect(calendarTypeText({ type: "Holiday", kind: "Special non-working" })).toBe("Holiday · Special non-working");
    expect(calendarTypeText({ type: "Holiday", kind: "Special working" })).toBe("Holiday · Special working");
    expect(calendarTypeText({ type: "Closure", kind: null })).toBe("Closure");
    expect(calendarTypeText({ type: "Other", kind: null })).toBe("Other");
  });

  it("is still a scheduled day only for a Special working holiday", () => {
    expect(isSpecialWorking({ type: "Holiday", kind: "Special working" })).toBe(true);
    expect(isSpecialWorking({ type: "Holiday", kind: "Regular" })).toBe(false);
    expect(isSpecialWorking({ type: "Closure", kind: null })).toBe(false);
    expect(STILL_SCHEDULED).toBe("Still a scheduled day");
  });
});

describe("the line under a date", () => {
  it("says who added a date HR added, with the day and month it was added", () => {
    expect(calendarSourceLine(manual)).toBe("Added 10 Nov by Ada Okafor");
    expect(calendarSourceLine({ ...manual, addedOn: "2026-01-03", addedByName: "Paolo Garcia" })).toBe("Added 3 Jan by Paolo Garcia");
  });

  it("says Set by HRMS for a seeded date, and adds Estimated while a seeded date is still an estimate", () => {
    expect(calendarSourceLine({ ...manual, source: "system" })).toBe("Set by HRMS");
    expect(calendarSourceLine({ ...manual, source: "system", estimated: true })).toBe("Set by HRMS · Estimated");
  });

  it("goes back to Set by HRMS once HR has edited an estimate, since the edit clears the mark", () => {
    const eid = { ...manual, source: "system" as const, estimated: true };
    expect(calendarSourceLine(eid)).toBe("Set by HRMS · Estimated");
    expect(calendarSourceLine({ ...eid, estimated: false })).toBe("Set by HRMS");
  });

  it("never calls a date HR added an estimate", () => {
    expect(calendarSourceLine({ ...manual, estimated: true })).toBe("Added 10 Nov by Ada Okafor");
  });
});

describe("the note under the table", () => {
  const NOTE = (years: string) => `HRMS added the Philippine holidays for ${years} from a maintained holiday library. Eid'l Fitr and Eid'l Adha are estimates until they are announced: correct them here, and add any one-off day when it is proclaimed. Dates added by HRMS can be edited or removed.`;

  it("reads as in the Figma when HRMS set any date, naming the year", () => {
    expect(seededNote([{ source: "system", date: "2026-11-30" }, { source: "manual", date: "2026-12-31" }])).toBe(NOTE("2026"));
  });

  it("names every year HRMS filled, in order", () => {
    expect(seededNote([{ source: "system", date: "2027-01-01" }, { source: "system", date: "2026-11-30" }])).toBe(NOTE("2026 and 2027"));
    expect(seededNote([{ source: "system", date: "2028-01-01" }, { source: "system", date: "2026-11-30" }, { source: "system", date: "2027-01-01" }])).toBe(NOTE("2026, 2027 and 2028"));
  });

  it("is none when HRMS set no date", () => {
    expect(seededNote([])).toBeNull();
    expect(seededNote([{ source: "manual", date: "2026-11-30" }])).toBeNull();
  });
});

describe("what each Holiday kind means", () => {
  it("says so for each, and a Regular holiday as in the Figma", () => {
    expect(Object.keys(KIND_HELP)).toEqual(["Regular", "Special non-working", "Special working"]);
    expect(KIND_HELP.Regular).toBe("A holiday set by law. Counted as a non-working date.");
    expect(KIND_HELP["Special working"]).toContain("still work");
    expect(KIND_HELP["Special working"]).toContain("scheduled day");
  });
});
