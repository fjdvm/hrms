import { describe, expect, it } from "vitest";
import { CUSTOM, DURATIONS, choiceFor, clock12, endAfterChange, endTimeFor, endsLabel, initialChoice, pastMidnightMessage } from "@/lib/session-duration";

describe("the listed durations", () => {
  it("are 30 min, 45 min, 1 h, 1.5 h, 2 h and 3 h", () =>
    expect(DURATIONS.map((duration) => [duration.minutes, duration.label])).toEqual([[30, "30 min"], [45, "45 min"], [60, "1 h"], [90, "1.5 h"], [120, "2 h"], [180, "3 h"]]));
});

describe("endTimeFor", () => {
  it.each([["14:00", 60, "15:00"], ["14:15", 45, "15:00"], ["09:00", 90, "10:30"], ["09:00", 120, "11:00"], ["08:00", 180, "11:00"], ["23:00", 30, "23:30"], ["23:15", 44, "23:59"]])(
    "%s + %i min = %s", (start, minutes, end) => expect(endTimeFor(start, minutes)).toEqual({ end, pastMidnight: false }));
  it.each([["23:30", 30], ["23:00", 120], ["22:30", 180], ["23:59", 1]])("%s + %i min runs past midnight", (start, minutes) =>
    expect(endTimeFor(start, minutes)).toEqual({ end: "", pastMidnight: true }));
  it.each(["", "9:00", "25:00", "abc"])("a start of %j has no end yet", (start) => expect(endTimeFor(start, 60)).toEqual({ end: "", pastMidnight: false }));
});

describe("choiceFor", () => {
  it("matches a saved start and end to a listed duration", () => {
    expect(choiceFor("14:15", "14:45")).toBe(30);
    expect(choiceFor("09:00", "10:30")).toBe(90);
    expect(choiceFor("08:00", "11:00")).toBe(180);
  });
  it("is custom for an unlisted duration, or an end that is not after the start", () => {
    expect(choiceFor("09:00", "09:50")).toBe(CUSTOM);
    expect(choiceFor("09:00", "13:00")).toBe(CUSTOM);
    expect(choiceFor("10:00", "09:00")).toBe(CUSTOM);
    expect(choiceFor("10:00", "10:00")).toBe(CUSTOM);
  });
  it("is nothing while a time is empty", () => {
    expect(choiceFor("", "10:00")).toBeNull();
    expect(choiceFor("09:00", "")).toBeNull();
  });
});

describe("initialChoice", () => {
  it("opens an existing record with its own duration, or Custom end time", () => {
    expect(initialChoice("14:00", "16:00", 60)).toBe(120);
    expect(initialChoice("14:00", "16:20", 60)).toBe(CUSTOM);
  });
  it("opens a new one with the default: 1 h for an Interview, 2 h for a Training", () => {
    expect(initialChoice("", "", 60)).toBe(60);
    expect(initialChoice("", "", 120)).toBe(120);
  });
});

describe("endAfterChange", () => {
  it("works the end out from the start for a listed duration", () => expect(endAfterChange(90, "13:00", "09:00")).toBe("14:30"));
  it("leaves a custom end as typed", () => expect(endAfterChange(CUSTOM, "13:00", "15:20")).toBe("15:20"));
  it("is empty past midnight or without a start", () => {
    expect(endAfterChange(120, "23:00", "")).toBe("");
    expect(endAfterChange(60, "", "10:00")).toBe("");
  });
});

describe("labels and the midnight message", () => {
  it("writes the end as Ends 3:00 PM", () => {
    expect(clock12("00:05")).toBe("12:05 AM");
    expect(clock12("12:00")).toBe("12:00 PM");
    expect(endsLabel("15:00")).toBe("Ends 3:00 PM");
  });
  it("says why an end past midnight is refused", () =>
    expect(pastMidnightMessage("23:00", 120)).toBe("2 h from 11:00 PM would end after midnight. Choose an earlier start or a shorter duration."));
  it("has no message when it ends the same day, or the end is custom", () => {
    expect(pastMidnightMessage("21:59", 120)).toBeUndefined();
    // Ending at exactly midnight cannot be stored as a same-day time, so it is refused too.
    expect(pastMidnightMessage("22:00", 120)).toBeDefined();
    expect(pastMidnightMessage("23:30", CUSTOM)).toBeUndefined();
  });
});
