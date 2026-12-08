import { describe, expect, it } from "vitest";
import { IMPORT_COLUMNS, locateColumns, rowsOf, type RawRow } from "@/lib/employee-import/headings";
import { ALREADY_EXISTS, checkRows, type Known } from "@/lib/employee-import/rules";
import { parseShift } from "@/lib/employee-import/shift";

const known: Known = {
  branches: ["Cainta", "Antipolo", "Main kitchen"], positions: ["Cashier", "Cook"],
  employeeNumbers: new Set(["br-emp-0001"]), biometricIds: new Set(["101"]), today: "2026-12-07",
};
const good: RawRow = {
  employeeNumber: "BR-EMP-0100", firstName: "Maria", middleName: "Dela", lastName: "Santos", email: "maria@example.test", phone: "0917 123 4567", branch: "cainta",
  position: "cashier", status: "regular", startDate: "2026-03-16", probationEndDate: "", biometricId: "7", shift: "Mon–Fri 08:00–17:00",
};
const check = (...rows: Partial<RawRow>[]) => checkRows(rows.map((row) => ({ ...good, ...row })), known);
const reasonOf = (row: Partial<RawRow>) => check(row).rejected[0]?.reason;

describe("a row that passes", () => {
  it("is saved with HRMS's own spelling of the branch and position, a full name and a structured shift", () => {
    const { ready } = check({});
    expect(ready).toHaveLength(1);
    expect(ready[0]).toMatchObject({ branch: "Cainta", position: "Cashier", status: "Regular", fullName: "Maria Dela Santos", phone: "0917 123 4567", biometricId: "7", shift: { days: [1, 2, 3, 4, 5], start: "08:00", end: "17:00" } });
  });
  it("may leave the middle name, phone, probation end date, Biometric ID and shift empty", () => {
    const { ready, withoutBiometricId } = check({ middleName: "", phone: "", biometricId: "", shift: "" });
    expect(ready[0]).toMatchObject({ middleName: null, phone: null, probationEndDate: null, biometricId: null, shift: null, fullName: "Maria Santos" });
    expect(withoutBiometricId).toBe(1);
  });
});

describe("a row that is rejected, for one plain reason", () => {
  it("an existing employee number is Already exists and is never overwritten", () => {
    expect(reasonOf({ employeeNumber: " br-emp-0001 " })).toBe(ALREADY_EXISTS);
  });
  it("names the allowed values for a branch, position or status that HRMS does not have", () => {
    expect(reasonOf({ branch: "Makati" })).toBe("Branch must be one of: Cainta, Antipolo, Main kitchen.");
    expect(reasonOf({ position: "Pilot" })).toBe("Position must be one of: Cashier, Cook.");
    expect(reasonOf({ status: "Onboarding" })).toBe("Status must be one of: Probationary, Regular.");
  });
  it("refuses a bad name, email, phone, date, Biometric ID and shift, checked and never repaired", () => {
    expect(reasonOf({ firstName: "M4ria" })).toMatch(/^Name:/);
    expect(reasonOf({ lastName: "" })).toBe("Last name is empty.");
    expect(reasonOf({ email: "maria@" })).toBe("Enter a valid email address.");
    expect(reasonOf({ phone: "call me" })).toMatch(/digits only/i);
    expect(reasonOf({ startDate: "16/03/2026" })).toMatch(/^Start date must be a real date/);
    expect(reasonOf({ startDate: "2026-02-30" })).toMatch(/^Start date must be a real date/);
    expect(reasonOf({ probationEndDate: "soon" })).toMatch(/^Probation end date must be a real date/);
    expect(reasonOf({ biometricId: "12 34" })).toMatch(/Biometric ID/);
    expect(reasonOf({ shift: "mornings" })).toMatch(/^Write the shift/);
  });
  it("refuses a future start date and a probation end before the start", () => {
    expect(reasonOf({ startDate: "2026-12-08" })).toBe("Start date is in the future.");
    expect(check({ startDate: "2026-12-07" }).ready).toHaveLength(1);
    expect(reasonOf({ probationEndDate: "2026-03-01" })).toBe("Probation end date is before the start date.");
  });
  it("refuses a Biometric ID HRMS already has, and a number or Biometric ID twice in the file (the first row stays)", () => {
    expect(reasonOf({ biometricId: "101" })).toBe("Already used by another Employee.");
    const twice = check({ employeeNumber: "A1", biometricId: "5" }, { employeeNumber: "a1", biometricId: "6" }, { employeeNumber: "A3", biometricId: "5" });
    expect(twice.ready.map((row) => row.employeeNumber)).toEqual(["A1"]);
    expect(twice.rejected.map(({ line, reason }) => ({ line, reason }))).toEqual([{ line: 2, reason: "Employee number appears twice in the file." }, { line: 3, reason: "Biometric ID appears twice in the file." }]);
    expect(twice.rejected[0].values.employeeNumber).toBe("a1");
  });
  it("counts every row once, whichever way it goes", () => {
    const result = check({ employeeNumber: "N1" }, { employeeNumber: "N2", branch: "x" }, { employeeNumber: "N3" });
    expect(result.total).toBe(3);
    expect(result.ready.length + result.rejected.length).toBe(3);
  });
});

describe("the shift cell", () => {
  it("reads days and times in one cell", () => {
    expect(parseShift("Mon-Sat 6:00 to 14:00")).toEqual({ days: [1, 2, 3, 4, 5, 6], start: "06:00", end: "14:00" });
    expect(parseShift("Mon, Wed, Fri 06:00–14:00")?.days).toEqual([1, 3, 5]);
    for (const bad of ["", "Fri–Mon 08:00–17:00", "Mon–Fri 17:00–08:00", "Mon–Fri 08:00", "Mon–Fri 25:00–26:00"]) expect(parseShift(bad), bad).toBeNull();
  });
});

describe("the template headings", () => {
  const headers = IMPORT_COLUMNS.map((column) => column.heading);
  it("finds each column by its heading, ignoring case, spacing and order", () => {
    const shuffled = [...headers].reverse().map((heading) => ` ${heading.toUpperCase()} `);
    const located = locateColumns(shuffled);
    if (!("at" in located)) throw new Error("expected columns");
    const cells = [shuffled.map((_, index) => `v${index}`)];
    expect(rowsOf(cells, located.at)[0].employeeNumber).toBe(`v${shuffled.length - 1}`);
  });
  it("names the headings that are missing", () => {
    expect(locateColumns(headers.filter((heading) => heading !== "Branch" && heading !== "Shift"))).toEqual({ missing: ["Branch", "Shift"] });
  });
});
