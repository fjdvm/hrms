import { describe, expect, it } from "vitest";
import { formatPesos, pesoDigits, pesoError } from "@/lib/money-input";
import { onlyRole } from "@/lib/portal/role-filter";
import { shiftError } from "@/lib/shift-rule";
import { expectedSalaryError } from "@/lib/applicant-input-rules";

describe("peso input", () => {
  it("keeps digits only and shows thousands commas", () => {
    expect(pesoDigits("₱35,000.50abc")).toBe("350005");
    expect(pesoDigits("99999999")).toBe("999999");
    expect(formatPesos("35000")).toBe("35,000");
    expect(formatPesos("")).toBe("");
  });

  it("reports an unrealistic amount as soon as it is typed", () => {
    expect(pesoError("999999", { max: 99_999 })).toMatch(/no more than ₱99,999/);
    expect(pesoError("0", { max: 99_999 })).toMatch(/at least ₱1/);
    expect(pesoError("20000", { min: 25_000, max: 99_999, minLabel: "the Salary from" })).toMatch(/at least ₱25,000 \(the Salary from\)/);
    expect(pesoError("35000", { max: 99_999 })).toBe("");
    expect(pesoError("", { max: 99_999 })).toBe("");
  });
});

describe("Expected salary against the job's pay", () => {
  it("accepts commas and holds the amount to Salary from and Salary to", () => {
    expect(expectedSalaryError("3,000", { from: 2_000, to: 3_500 })).toBe("");
    expect(expectedSalaryError("4,000", { from: 2_000, to: 3_500 })).toMatch(/above the job's Salary to of ₱3,500/);
    expect(expectedSalaryError("1,000", { from: 2_000, to: 3_500 })).toMatch(/below the job's Salary from of ₱2,000/);
    expect(expectedSalaryError("999,999")).toBe("");
    expect(expectedSalaryError("12ab")).toMatch(/whole amount/);
  });
});

describe("shift rule", () => {
  it("allows exactly 9 hours, morning start, afternoon end", () => {
    expect(shiftError("09:00", "18:00")).toBe("");
    expect(shiftError("09:00", "17:00")).toMatch(/exactly 9 hours/);
    expect(shiftError("09:00", "19:00")).toMatch(/exactly 9 hours/);
    expect(shiftError("13:00", "22:00")).toMatch(/morning/);
    expect(shiftError("", "18:00")).toBe("");
  });
});

describe("HRMS Manager filter", () => {
  const staff: { id: string; role?: string }[] = [{ id: "1", role: "HRMS Manager" }, { id: "2", role: "Cashier" }, { id: "3", role: " hrms manager " }];
  it("keeps only HRMS Managers", () => {
    expect(onlyRole(staff).map((member) => member.id)).toEqual(["1", "3"]);
  });
  it("returns everyone when the Portal sends no role at all", () => {
    expect(onlyRole([{ id: "1" }, { id: "2" }] as { id: string; role?: string }[])).toHaveLength(2);
  });
});
