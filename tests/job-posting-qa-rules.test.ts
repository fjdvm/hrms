import { describe, expect, it } from "vitest";
import { postingShiftError, scheduleFromForm } from "@/lib/posting-schedule";
import { MAX_OPENINGS, MAX_SALARY } from "@/lib/job-postings";

describe("job posting QA rules", () => {
  it("allows a morning start, an afternoon end and exactly 9 hours", () => {
    expect(postingShiftError("08:00", "17:00")).toBe("");
    expect(postingShiftError("09:00", "18:00")).toBe("");
  });

  it("refuses an afternoon start, a morning end and any shift that is not 9 hours", () => {
    expect(postingShiftError("13:00", "20:00")).toMatch(/morning/);
    expect(postingShiftError("06:00", "11:00")).toMatch(/PM/);
    expect(postingShiftError("07:00", "17:00")).toMatch(/exactly 9 hours/);
    expect(postingShiftError("09:00", "17:00")).toMatch(/exactly 9 hours/);
  });

  it("rejects such a schedule when the form is saved", () => {
    const data = new FormData();
    data.set("workDays", "1,2,3,4,5");
    data.set("shiftStart", "13:00");
    data.set("shiftEnd", "21:00");
    expect(scheduleFromForm(data).invalid).toBe(true);
  });

  it("limits openings to two digits and salary to five", () => {
    expect(MAX_OPENINGS).toBe(99);
    expect(MAX_SALARY).toBe(99_999);
  });
});

import { addRequiredDocument } from "@/lib/job-posting-form";
import { screeningCriteriaError, templateNameError } from "@/lib/job-posting-text-rules";

describe("job posting text rules", () => {
  it("accepts short plain criteria and refuses long, odd or too many", () => {
    expect(screeningCriteriaError(["At least 1 year of kitchen experience"])).toBe("");
    expect(screeningCriteriaError(["<script>alert(1)</script>"])).toMatch(/can only use/);
    expect(screeningCriteriaError(["word ".repeat(16)])).toMatch(/15 words/);
    expect(screeningCriteriaError(Array.from({ length: 11 }, () => "Reliable"))).toMatch(/at most 10/);
  });

  it("limits template names and custom document names", () => {
    expect(templateNameError("Baker, main kitchen")).toBe("");
    expect(templateNameError("x".repeat(61))).toMatch(/60/);
    expect(addRequiredDocument([], "Barangay clearance")).toEqual({ documents: ["Barangay clearance"] });
    expect(addRequiredDocument([], "@@@")).toHaveProperty("error");
  });
});
