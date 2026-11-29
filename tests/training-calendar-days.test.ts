import { describe, expect, it } from "vitest";
import { trainingCalendarDayEvents, trainingDayIsOff, trainingDayKind, trainingDayNote, trainingDayText } from "@/lib/training-calendar";
import type { TrainingDate } from "@/lib/company-calendar";

const bonifacio: TrainingDate = { date: "2026-11-30", name: "Bonifacio Day", type: "Holiday", kind: "Regular" };
const edsa: TrainingDate = { date: "2026-02-25", name: "EDSA Revolution Anniversary", type: "Holiday", kind: "Special working" };
const saints: TrainingDate = { date: "2026-11-01", name: "All Saints' Day", type: "Holiday", kind: "Special non-working" };
const inventory: TrainingDate = { date: "2026-11-07", name: "Year-end inventory", type: "Closure", kind: null };
const outing: TrainingDate = { date: "2026-12-24", name: "Company outing", type: "Other", kind: null };

describe("what a calendar date is called on the Training calendar", () => {
  it("is a day off unless it is a Special working day", () => {
    expect([bonifacio, saints, inventory, outing].map(trainingDayIsOff)).toEqual([true, true, true, true]);
    expect(trainingDayIsOff(edsa)).toBe(false);
  });

  it("reads 'name · kind', with Holiday for a Regular or Special non-working holiday", () => {
    expect(trainingDayText(bonifacio)).toBe("Bonifacio Day · Holiday");
    expect(trainingDayText(saints)).toBe("All Saints' Day · Holiday");
    expect(trainingDayText(inventory)).toBe("Year-end inventory · Closure");
    expect(trainingDayText(outing)).toBe("Company outing · Non-working day");
    expect(trainingDayText(edsa)).toBe("EDSA Revolution Anniversary · Special working day");
    expect(trainingDayKind(edsa)).toBe("Special working day");
  });
});

describe("the dates as calendar events", () => {
  it("makes one background event per date in the week view: the shading, with the chip as its content", () => {
    const events = trainingCalendarDayEvents([bonifacio, edsa, inventory], "week");

    expect(events).toHaveLength(3);
    expect(events.every((event) => event.display === "background" && event.allDay && event.extendedProps.chip)).toBe(true);
    expect(events.map((event) => [event.start, event.end])).toEqual([["2026-11-30", "2026-12-01"], ["2026-02-25", "2026-02-26"], ["2026-11-07", "2026-11-08"]]);
    expect(events.map((event) => event.classNames)).toEqual([["hrms-day-off"], ["hrms-day-working"], ["hrms-day-off"]]);
    expect(events.map((event) => event.title)).toEqual(["Bonifacio Day · Holiday", "EDSA Revolution Anniversary · Special working day", "Year-end inventory · Closure"]);
  });

  it("makes a shading event without a chip and a separate chip event per day off in the month view, and only the chip for a Special working day", () => {
    const events = trainingCalendarDayEvents([bonifacio, edsa], "month");

    expect(events.map((event) => [event.id, event.display ?? "regular", event.extendedProps.chip, event.classNames])).toEqual([
      ["day-2026-11-30", "background", false, ["hrms-day-off"]],
      ["day-chip-2026-11-30", "regular", true, ["hrms-day-chip"]],
      ["day-chip-2026-02-25", "regular", true, ["hrms-day-chip"]],
    ]);
  });

  it("rolls over a month end and a year end for the end of the day", () => {
    expect(trainingCalendarDayEvents([{ ...bonifacio, date: "2026-12-31" }], "week")[0].end).toBe("2027-01-01");
    expect(trainingCalendarDayEvents([{ ...bonifacio, date: "2026-02-28" }], "week")[0].end).toBe("2026-03-01");
  });

  it("gives unique ids, and nothing for no dates", () => {
    const events = trainingCalendarDayEvents([bonifacio, saints, inventory, outing, edsa], "month");
    expect(new Set(events.map((event) => event.id)).size).toBe(events.length);
    expect(trainingCalendarDayEvents([], "week")).toEqual([]);
    expect(trainingCalendarDayEvents([], "month")).toEqual([]);
  });
});

describe("the note on the Training form", () => {
  it("reads 'date is name (kind) on the Company calendar. You can still save this training.'", () => {
    expect(trainingDayNote(bonifacio)).toBe("30 Nov 2026 is Bonifacio Day (Regular holiday) on the Company calendar. You can still save this training.");
    expect(trainingDayNote(saints)).toBe("1 Nov 2026 is All Saints' Day (Special non-working holiday) on the Company calendar. You can still save this training.");
    expect(trainingDayNote(inventory)).toBe("7 Nov 2026 is Year-end inventory (Closure) on the Company calendar. You can still save this training.");
    expect(trainingDayNote(outing)).toBe("24 Dec 2026 is Company outing (Non-working date) on the Company calendar. You can still save this training.");
  });

  it("is none for a Special working day, which is a working day", () => {
    expect(trainingDayNote(edsa)).toBeNull();
  });
});
