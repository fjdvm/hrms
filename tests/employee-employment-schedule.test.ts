import { expect, it } from "vitest";
import { compactWorkingDays, workScheduleOf } from "@/lib/employee-employment";

const MON_SAT = [1, 2, 3, 4, 5, 6];
const base = { schedule: "Mon-Fri", shiftStart: "08:00", shiftEnd: "17:00", workingDays: [1, 2, 3, 4, 5] };

it("reads a run of three or more days as a range", () => {
  expect(compactWorkingDays(MON_SAT)).toBe("Mon–Sat");
  expect(compactWorkingDays([1, 2, 3, 4, 5, 6, 7])).toBe("Mon–Sun");
  expect(compactWorkingDays([3, 4, 5])).toBe("Wed–Fri");
});

it("lists days that are not a run of three, in week order and without repeats", () => {
  expect(compactWorkingDays([1, 2])).toBe("Mon, Tue");
  expect(compactWorkingDays([6])).toBe("Sat");
  expect(compactWorkingDays([5, 1, 3, 3])).toBe("Mon, Wed, Fri");
  expect(compactWorkingDays([1, 2, 3, 5])).toBe("Mon–Wed, Fri");
  expect(compactWorkingDays([1, 2, 4, 5])).toBe("Mon, Tue, Thu, Fri");
});

it("shows the days and the shift hours when the whole shift is set", () => {
  expect(workScheduleOf({ ...base, workingDays: MON_SAT, shiftStart: "06:00", shiftEnd: "14:00" })).toBe("Mon–Sat · 6:00 AM – 2:00 PM");
  expect(workScheduleOf(base)).toBe("Mon–Fri · 8:00 AM – 5:00 PM");
  expect(workScheduleOf({ ...base, workingDays: [1, 3, 5], shiftEnd: "12:30" })).toBe("Mon, Wed, Fri · 8:00 AM – 12:30 PM");
});

it("shows the stored schedule text when no shift is set", () => {
  expect(workScheduleOf({ schedule: "Mon-Fri", shiftStart: null, shiftEnd: null, workingDays: null })).toBe("Mon-Fri");
});

it("treats a partly filled shift as no shift", () => {
  expect(workScheduleOf({ ...base, shiftStart: null })).toBe("Mon-Fri");
  expect(workScheduleOf({ ...base, shiftEnd: null })).toBe("Mon-Fri");
  expect(workScheduleOf({ ...base, workingDays: null })).toBe("Mon-Fri");
  expect(workScheduleOf({ ...base, workingDays: [] })).toBe("Mon-Fri");
  expect(workScheduleOf({ ...base, shiftStart: "25:99" })).toBe("Mon-Fri");
});
