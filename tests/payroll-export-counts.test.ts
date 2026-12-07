import { describe, expect, it } from "vitest";
import { holidayCount, payrollCounts } from "@/lib/payroll-export/counts";
import { coverageWarning, daysWithoutData } from "@/lib/payroll-export/coverage";
import { scoreEvaluation } from "@/lib/performance-scoring";

const shift = { start: "08:00", end: "17:00" };
const days = ["2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19", "2026-11-20"];
const base = { shift, graceMinutes: 10, scheduledDays: days, excusedDays: [] as string[], coveredThrough: "2026-11-20" };

describe("payroll counts", () => {
  it("counts present, late (count and minutes), undertime and overtime, and treats exactly shift start plus grace as on time", () => {
    const rows = [
      { date: "2026-11-16", timeIn: "08:10", timeOut: "17:00" }, // on time (exactly start + grace)
      { date: "2026-11-17", timeIn: "08:11", timeOut: "16:30" }, // late 11 min, undertime 30
      { date: "2026-11-18", timeIn: "07:55", timeOut: "18:30" }, // overtime 1.5 h
    ];
    expect(payrollCounts({ ...base, rows })).toEqual({ present: 3, absences: 2, lates: 1, lateMinutes: 11, undertimeMinutes: 30, noDataDays: 0, approvedLeave: 0, overtimeHours: 1.5 });
  });

  it("agrees with the scoring engine on present, late and early-out days", () => {
    const rows = [
      { date: "2026-11-16", timeIn: "08:30", timeOut: "17:00" }, { date: "2026-11-17", timeIn: "08:00", timeOut: "15:00" },
      { date: "2026-11-18", timeIn: "08:00", timeOut: null }, { date: "2026-11-19", timeIn: "08:00", timeOut: "17:00" },
    ];
    const scored = scoreEvaluation({
      rows, shift, graceMinutes: 10, scheduledDays: days, excusedDays: ["2026-11-20"], training: { completed: 0, due: 0 }, rating: null,
      weights: { attendanceRate: 100, punctuality: 0, fullShift: 0, trainingCompletion: 0, evaluatorRating: 0 },
    });
    const counts = payrollCounts({ ...base, rows, excusedDays: ["2026-11-20"] });
    expect(counts.present).toBe(scored.counts.present);
    expect(counts.lates).toBe(scored.counts.late);
    expect(counts.approvedLeave).toBe(1);
    expect(counts.absences).toBe(scored.counts.counted - scored.counts.present);
  });

  it("leaves days after the last imported date as no data, never as absences", () => {
    const rows = [{ date: "2026-11-16", timeIn: "08:00", timeOut: "17:00" }, { date: "2026-11-17", timeIn: "08:00", timeOut: "17:00" }];
    const counts = payrollCounts({ ...base, rows, coveredThrough: "2026-11-18" });
    expect(counts).toMatchObject({ present: 2, absences: 1, noDataDays: 2 }); // 18th is covered and empty; 19th and 20th are not
  });

  it("counts an excused day as approved leave and not as an absence, and an HR-marked Absent day as an absence", () => {
    const rows = [{ date: "2026-11-16", timeIn: "08:00", timeOut: "17:00" }, { date: "2026-11-17", timeIn: "08:00", timeOut: "17:00" }];
    const counts = payrollCounts({ ...base, rows, excusedDays: ["2026-11-18"], absentDays: ["2026-11-17"] });
    expect(counts).toMatchObject({ present: 1, approvedLeave: 1, absences: 3 });
  });

  it("counts a confirmed no-attendance Employee as absent through the covered days and no data after", () => {
    expect(payrollCounts({ ...base, rows: [], coveredThrough: "2026-11-18", noAttendanceConfirmed: true })).toMatchObject({ present: 0, absences: 3, noDataDays: 2 });
    expect(payrollCounts({ ...base, rows: [], coveredThrough: "2026-11-18" })).toMatchObject({ absences: 0, noDataDays: 5 });
  });

  it("counts holidays that fall on the Employee's working days from their start date", () => {
    const input = { periodStart: "2026-11-01", periodEnd: "2026-11-30", employeeStart: "2026-11-10", workingDays: [1, 2, 3, 4, 5], nonWorkingDates: ["2026-11-02", "2026-11-30", "2026-11-14"] };
    expect(holidayCount(input)).toBe(1); // 2 Nov is before the start; 14 Nov is a Saturday
  });
});

describe("coverage", () => {
  const period = { start: "2026-11-16", end: "2026-11-30" };
  it("is silent when the whole period is covered and nobody lacks attendance", () => {
    expect(coverageWarning(period, { coveredThrough: "2026-11-30", noDataDays: 0, employeesWithNoAttendance: 0 })).toBeNull();
  });
  it("says days without an import are no data, not absences, and names the Employees listed at the end", () => {
    expect(coverageWarning(period, { coveredThrough: "2026-11-27", noDataDays: 3, employeesWithNoAttendance: 2 }))
      .toBe("Attendance covers 16 – 27 Nov. 3 days have no import yet and show as no data, not as absences. 2 Employees have no attendance in the period and are listed at the end of the file.");
  });
  it("says so when nothing was imported for the period", () => {
    expect(coverageWarning(period, { coveredThrough: null, noDataDays: 10, employeesWithNoAttendance: 4 })).toMatch(/No attendance has been imported/);
  });
  it("counts the days nobody has data for", () => {
    expect(daysWithoutData(["2026-11-16", "2026-11-16", "2026-11-28"], "2026-11-20")).toBe(1);
    expect(daysWithoutData(["2026-11-16"], null)).toBe(1);
  });
});
