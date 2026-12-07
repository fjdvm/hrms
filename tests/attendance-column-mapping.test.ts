import { describe, expect, it } from "vitest";
import { applyMapping, checkMapping, dateText, signatureOf, suggestMapping, timeText } from "@/lib/attendance-import/column-mapping";
import { readTable } from "@/lib/attendance-import/table-reader";

const HEADERS = ["Employee No.", "Date", "In", "Out", "Full name", "Branch"];
const table = (rows: string[][]) => ({ sheetName: "Sheet1", headers: HEADERS, rows });
const MAP = { biometricId: 0, date: 1, timeIn: 2, timeOut: 3 };

describe("the table reader", () => {
  it("takes the first row of three or more headings and the rows under it, skipping blank rows", () => {
    const found = readTable([{ name: "S", cells: [["Report"], ["", ""], ["ID", "Date", "In", ""], ["7", "2026-11-03", "08:51", ""], ["", "", "", ""], ["8", "2026-11-03", "09:00", ""]] }]);
    expect(found).toEqual({ sheetName: "S", headers: ["ID", "Date", "In"], rows: [["7", "2026-11-03", "08:51"], ["8", "2026-11-03", "09:00"]] });
  });
  it("names a blank heading by its position, and finds nothing in a sheet with no data rows", () => {
    expect(readTable([{ name: "S", cells: [["ID", "", "In", "Out"], ["7", "x", "08:00", ""]] }])?.headers).toEqual(["ID", "Column 2", "In", "Out"]);
    expect(readTable([{ name: "S", cells: [["ID", "Date", "In"]] }])).toBeNull();
  });
});

describe("a mapping", () => {
  it("needs Biometric ID, Date and Time in, each once, inside the table; Time out is optional", () => {
    expect(checkMapping(MAP, 6)).toEqual(MAP);
    expect(checkMapping({ ...MAP, timeOut: null }, 6)).toEqual({ ...MAP, timeOut: null });
    expect(checkMapping({ biometricId: 0, date: 1 }, 6)).toBeNull();
    expect(checkMapping({ ...MAP, date: 0 }, 6)).toBeNull();
    expect(checkMapping({ ...MAP, timeOut: 2 }, 6)).toBeNull();
    expect(checkMapping({ ...MAP, timeIn: 9 }, 6)).toBeNull();
    expect(checkMapping({ ...MAP, timeIn: "2" }, 6)).toBeNull();
    expect(checkMapping(null, 6)).toBeNull();
  });
  it("suggests only what the headings clearly name, and never the name column", () => {
    expect(suggestMapping(HEADERS)).toEqual(MAP);
    expect(suggestMapping(["Foo", "Bar", "Baz"])).toEqual({ biometricId: undefined, date: undefined, timeIn: undefined, timeOut: undefined });
  });
  it("gives the same signature to the same headings, whatever their case and spacing", () => {
    expect(signatureOf(["Employee  No.", "DATE"])).toBe(signatureOf(["employee no.", "date"]));
    expect(signatureOf(["A", "B"])).not.toBe(signatureOf(["B", "A"]));
  });
});

describe("values are read as written, never repaired", () => {
  it("takes YYYY-MM-DD and YYYY/MM/DD only, and only real dates", () => {
    expect(dateText("2026-11-03")).toBe("2026-11-03");
    expect(dateText("2026/11/3")).toBe("2026-11-03");
    for (const bad of ["11/03/2026", "3 Nov 2026", "2026-02-30", "", "abc"]) expect(dateText(bad)).toBeNull();
  });
  it("takes H:MM and HH:MM only", () => {
    expect(timeText("8:51")).toBe("08:51");
    expect(timeText("18:42")).toBe("18:42");
    for (const bad of ["25:00", "8.51", "08:51:30", "", "noon"]) expect(timeText(bad)).toBeNull();
  });
});

describe("applying a mapping", () => {
  it("groups rows by Biometric ID into the shape a scanner export has, with the period from the first to the last date", () => {
    const file = applyMapping(table([["7", "2026-11-03", "08:51", "18:42", "VIRA", "x"], ["7", "2026-11-04", "09:00", "", "VIRA", "x"], ["11", "2026-11-03", "08:00", "17:00", "ROLDAN", "x"]]), MAP);
    expect(file).toMatchObject({ from: "2026-11-03", to: "2026-11-04" });
    expect(file?.people.map((p) => [p.deviceId, p.firstName, p.days.length])).toEqual([["7", "", 2], ["11", "", 1]]);
    expect(file?.people[0].days[1]).toEqual({ date: "2026-11-04", timeIn: "09:00", timeOut: null });
  });
  it("ignores unmapped columns, so the name never reaches the result", () => {
    const file = applyMapping(table([["7", "2026-11-03", "08:51", "", "VIRA", "Cainta"]]), { ...MAP, timeOut: null });
    expect(JSON.stringify(file)).not.toMatch(/VIRA|Cainta/);
  });
  it("rejects a bad date or time with its reason, and a time-out it cannot read, instead of fixing it", () => {
    const file = applyMapping(table([["7", "03/11/2026", "08:51", "", "", ""], ["7", "2026-11-03", "8.51", "", "", ""], ["7", "2026-11-04", "08:00", "late", "", ""], ["7", "2026-11-05", "08:00", "17:00", "", ""]]), MAP);
    expect(file?.people[0].rejected).toEqual([{ date: null, reason: "invalid-date" }, { date: "2026-11-03", reason: "invalid-time" }, { date: "2026-11-04", reason: "invalid-time" }]);
    expect(file?.people[0].days).toHaveLength(1);
  });
  it("keeps a row whose Biometric ID is not a number for the preview to reject, and finds nothing when no date is valid", () => {
    expect(applyMapping(table([["A-7", "2026-11-03", "08:00", "", "", ""]]), MAP)?.people[0]).toMatchObject({ deviceId: null, days: [{ date: "2026-11-03" }] });
    expect(applyMapping(table([["7", "nope", "08:00", "", "", ""]]), MAP)).toBeNull();
  });
});
