import { describe, expect, it } from "vitest";
import type { AllowedValues, Taken } from "@/lib/employee-import/allowed-values";
import { COLUMN_KEYS, checkMapping, suggestMapping, templateMapping, EMPLOYEE_COLUMNS, type ColumnKey, type RawRow } from "@/lib/employee-import/columns";
import { checkRows } from "@/lib/employee-import/row-rules";

const allowed: AllowedValues = {
  branches: ["Cainta", "Marikina"], positions: ["Cashier", "Head Cook"],
  shifts: [{ label: "Mon–Sat · 6:00 AM – 2:00 PM", start: "06:00", end: "14:00", days: [1, 2, 3, 4, 5, 6] }],
};
const taken: Taken = { employeeNumbers: new Set(["BR-EMP-0001"]), biometricIds: new Set(["101"]) };
const TODAY = "2026-12-07";
const good: Record<ColumnKey, string> = {
  employeeNumber: "BR-EMP-0100", firstName: "Maria", middleName: "Dela", lastName: "Santos", email: "maria@example.test", phone: "09171234567", branch: "Cainta",
  position: "Cashier", status: "Regular", startDate: "2024-01-15", probationEndDate: "", biometricId: "555", shift: "Mon-Sat · 6:00 AM - 2:00 PM",
};
const row = (changes: Partial<Record<ColumnKey, string>> = {}, rowNumber = 1): RawRow => ({ rowNumber, values: { ...good, ...changes } });
const reasons = (changes: Partial<Record<ColumnKey, string>>) => checkRows([row(changes)], allowed, taken, TODAY).rejected[0]?.reasons ?? [];

describe("each column's rule", () => {
  it("accepts a good row and builds the Employee from it", () => {
    const { ready, rejected } = checkRows([row()], allowed, taken, TODAY);
    expect(rejected).toEqual([]);
    expect(ready[0]).toMatchObject({ employeeNumber: "BR-EMP-0100", fullName: "Maria Dela Santos", status: "Regular", shift: { start: "06:00", end: "14:00" }, biometricId: "555", probationEndDate: null });
  });

  it("matches branch, position, status and shift ignoring case, extra spaces and the dash style, and uses HRMS's own spelling", () => {
    const { ready } = checkRows([row({ branch: "  cainta ", position: "CASHIER", status: "regular", shift: "mon–sat · 6:00 am – 2:00 pm" })], allowed, taken, TODAY);
    expect(ready[0]).toMatchObject({ branch: "Cainta", position: "Cashier", status: "Regular", shift: { label: "Mon–Sat · 6:00 AM – 2:00 PM" } });
  });

  it.each([
    ["branch", { branch: "Baguio" }, "Branch is not one HRMS has. Allowed: Cainta, Marikina."],
    ["position", { position: "Astronaut" }, "Position is not one HRMS has. Allowed: Cashier, Head Cook."],
    ["status", { status: "Onboarding" }, "Status must be Probationary or Regular."],
    ["shift", { shift: "Night" }, "Shift is not one HRMS has. Allowed: Mon–Sat · 6:00 AM – 2:00 PM."],
  ] as const)("rejects an unknown %s and lists the allowed values", (_, changes, message) => {
    expect(reasons(changes)).toEqual([message]);
  });

  it("points to the Notes sheet when a list is long", () => {
    const many = { ...allowed, positions: Array.from({ length: 40 }, (_, i) => `Role ${i + 1}`) };
    const [item] = checkRows([row({ position: "Nope" })], many, taken, TODAY).rejected;
    expect(item.reasons[0]).toContain("and 25 more (see the Notes sheet of the template)");
  });

  it("rejects a future start date, a bad date and a probation end before the start", () => {
    expect(reasons({ startDate: "2026-12-08" })).toEqual(["Start date can't be in the future. Future hires go through Onboarding."]);
    expect(reasons({ startDate: "2026-02-30" })).toEqual(["Start date must be a real date written as YYYY-MM-DD."]);
    expect(reasons({ startDate: "15/01/2024" })).toEqual(["Start date must be a real date written as YYYY-MM-DD."]);
    expect(reasons({ probationEndDate: "2023-12-31" })).toEqual(["Probation end date can't be before the start date."]);
    expect(checkRows([row({ startDate: TODAY })], allowed, taken, TODAY).ready).toHaveLength(1);
  });

  it("needs a probation end date for a Probationary row only", () => {
    expect(reasons({ status: "Probationary" })).toEqual(["A Probationary Employee needs a probation end date."]);
    expect(checkRows([row({ status: "Probationary", probationEndDate: "2026-12-31" })], allowed, taken, TODAY).ready[0].status).toBe("Probationary");
  });

  it("rejects a duplicate employee number as Already exists, in any letter case, and never as a repeat of the file's own row", () => {
    expect(reasons({ employeeNumber: "br-emp-0001" })).toEqual(["Already exists."]);
    const { ready, rejected } = checkRows([row({}, 1), row({ biometricId: "" }, 2)], allowed, taken, TODAY);
    expect(ready).toHaveLength(1);
    expect(rejected[0]).toMatchObject({ rowNumber: 2, reasons: ["This employee number appears more than once in the file."] });
  });

  it("rejects a Biometric ID that is not digits, is used in HRMS, or is used twice in the file", () => {
    expect(reasons({ biometricId: "12AB" })).toEqual(["Biometric ID can only have digits, up to 12."]);
    expect(reasons({ biometricId: "101" })).toEqual(["Biometric ID already belongs to another Employee."]);
    const { rejected } = checkRows([row({}, 1), row({ employeeNumber: "BR-EMP-0101" }, 2)], allowed, taken, TODAY);
    expect(rejected[0].reasons).toEqual(["This Biometric ID appears more than once in the file."]);
  });

  it("checks names, email and phone with the shared rules and never repairs them", () => {
    expect(reasons({ firstName: "Mar1a" })).toEqual(["First name: Use letters, spaces, apostrophes, hyphens and periods only."]);
    expect(reasons({ lastName: "" })).toEqual(["Last name is required."]);
    expect(reasons({ email: "maria.example.test" })).toEqual(["Enter a valid email address."]);
    expect(reasons({ phone: "9171234567" })).toEqual(["Phone: use 09XXXXXXXXX or +639XXXXXXXXX."]);
    expect(checkRows([row({ phone: "+639171234567", middleName: "" })], allowed, taken, TODAY).ready[0]).toMatchObject({ phone: "+639171234567", fullName: "Maria Santos" });
  });

  it("lists every problem of a row at once and counts rows without a Biometric ID", () => {
    expect(reasons({ branch: "X", email: "", startDate: "" })).toHaveLength(3);
    const checked = checkRows([row({ biometricId: "" }, 1), row({ employeeNumber: "BR-EMP-0101" }, 2)], allowed, taken, TODAY);
    expect(checked).toMatchObject({ withoutBiometricId: 1 });
    expect(checked.ready).toHaveLength(2);
  });

  it("does not hold government numbers, bank details, addresses or emergency contacts as columns", () => {
    expect(COLUMN_KEYS).toHaveLength(13);
    expect(EMPLOYEE_COLUMNS.map((column) => column.label).join(" ")).not.toMatch(/sss|tin|philhealth|pag-?ibig|bank|address|emergency/i);
  });
});

describe("matching the file's headings", () => {
  const headings = EMPLOYEE_COLUMNS.map((column) => column.label);
  it("takes the template's headings as they are, in any order, and the rejected-rows file's two extra headings", () => {
    expect(templateMapping(headings)).toMatchObject({ employeeNumber: 0, shift: 12 });
    expect(templateMapping([...headings].reverse())).toMatchObject({ employeeNumber: 12, shift: 0 });
    expect(templateMapping([...headings, "Row in your file", "Why it was rejected"])).not.toBeNull();
    expect(templateMapping([...headings, "Salary"])).toBeNull();
  });

  it("suggests columns from similar headings and checks a mapping: required present, in range, no column twice", () => {
    const suggested = suggestMapping(["Emp No.", "Given Name", "Surname", "E-mail", "Store", "Job Title", "Employment Status", "Date Hired", "Schedule", "Mobile", "Biometric No", "Middle Name", "Probation"]);
    expect(suggested).toMatchObject({ employeeNumber: 0, firstName: 1, lastName: 2, email: 3, branch: 4, position: 5, status: 6, startDate: 7, shift: 8 });
    expect(checkMapping(suggested, 13)).not.toBeNull();
    expect(checkMapping({ ...suggested, email: null }, 13)).toBeNull();
    expect(checkMapping({ ...suggested, email: 1 }, 13)).toBeNull();
    expect(checkMapping({ ...suggested, shift: 40 }, 13)).toBeNull();
  });
});
