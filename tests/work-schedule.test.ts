import { expect, it } from "vitest";
import { PRESET_DAYS, SCHEDULE_MESSAGES, SCHEDULE_PRESETS, presetOf, readSchedule, scheduleProblems, scheduleSummary } from "@/lib/work-schedule";
import { readOfferForm } from "@/lib/offer-view";

const ok = { days: [1, 2, 3, 4, 5, 6], start: "06:00", end: "14:00" };

it("offers Mon–Fri, Mon–Sat and Custom, with no Every day preset", () => {
  expect(SCHEDULE_PRESETS).toEqual(["Mon–Fri", "Mon–Sat", "Custom"]);
  expect(PRESET_DAYS["Mon–Sat"]).toEqual([1, 2, 3, 4, 5, 6]);
  expect(presetOf([1, 2, 3, 4, 5, 6, 7])).toBe("Custom");
  expect(presetOf([5, 4, 3, 2, 1])).toBe("Mon–Fri");
  expect(presetOf([1, 3])).toBe("Custom");
});

it("accepts a day-shift schedule and writes its summary", () => {
  expect(scheduleProblems(ok)).toEqual({});
  expect(scheduleSummary(ok)).toBe("Mon–Sat · 6:00 AM – 2:00 PM");
  expect(scheduleSummary({ days: [1, 3], start: "09:30", end: "17:00" })).toBe("Mon, Wed · 9:30 AM – 5:00 PM");
});

it("refuses no day, a missing time, and an end that is not after the start (no night shift)", () => {
  expect(scheduleProblems({ ...ok, days: [] }).days).toBe(SCHEDULE_MESSAGES.days);
  expect(scheduleProblems({ ...ok, days: [0, 8] }).days).toBe(SCHEDULE_MESSAGES.days);
  expect(scheduleProblems({ ...ok, start: "" }).start).toBe(SCHEDULE_MESSAGES.start);
  expect(scheduleProblems({ ...ok, end: "" }).end).toBe(SCHEDULE_MESSAGES.end);
  expect(scheduleProblems({ ...ok, start: "22:00", end: "06:00" }).end).toBe(SCHEDULE_MESSAGES.order);
  expect(scheduleProblems({ ...ok, start: "08:00", end: "08:00" }).end).toBe(SCHEDULE_MESSAGES.order);
  expect(scheduleProblems(undefined)).toMatchObject({ days: expect.any(String), start: expect.any(String), end: expect.any(String) });
});

it("reads the form's text values, or reports what is wrong", () => {
  expect(readSchedule({ workDays: "1,2,3", shiftStart: "06:00", shiftEnd: "14:00" }).schedule).toEqual({ days: [1, 2, 3], start: "06:00", end: "14:00" });
  expect(readSchedule({ workDays: "", shiftStart: "", shiftEnd: "" }).problems).toMatchObject({ days: SCHEDULE_MESSAGES.days });
});

it("names each wrong schedule input on the Offer form, including a night shift", () => {
  const base = { monthlySalary: "19000", startDate: "2099-11-03", employmentType: "Full-time", probation: "None", reportsTo: "Paolo Garcia" };
  expect(readOfferForm({ ...base, workDays: "1,2", shiftStart: "06:00", shiftEnd: "14:00" }).terms?.workSchedule).toEqual({ days: [1, 2], start: "06:00", end: "14:00" });
  expect(readOfferForm({ ...base, workDays: "", shiftStart: "", shiftEnd: "" }).errors).toMatchObject({ workDays: expect.any(String), shiftStart: expect.any(String), shiftEnd: expect.any(String) });
  expect(readOfferForm({ ...base, workDays: "1", shiftStart: "22:00", shiftEnd: "06:00" }).errors.shiftEnd).toBe(SCHEDULE_MESSAGES.order);
});
