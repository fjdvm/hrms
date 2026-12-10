import { describe, expect, it } from "vitest";
import { matchPeople, type MatchEmployee } from "@/lib/attendance-import/matcher";
import { parseScannerLogs } from "@/lib/attendance-import/scanner-parser";
import { readSheets, UnreadableFile } from "@/lib/attendance-import/sheet-reader";
import { csv, LOGS, workbook } from "./attendance-import-fixture";

const readLogs = (bytes: Uint8Array) => {
  const sheets = readSheets(bytes);
  return sheets.find((sheet) => sheet.name === "Attendance Logs") ?? sheets[0];
};

describe("the scanner parser", () => {
  const file = parseScannerLogs(LOGS)!;
  it("reads the period, the device ids and first names, and one time-in and time-out per day (first and last punch)", () => {
    expect(file).toMatchObject({ from: "2026-11-01", to: "2026-11-04" });
    expect(file.people.map((p) => [p.deviceId, p.firstName])).toEqual([["101", "Maria"], ["102", "Juan"], ["999", "Pedro"]]);
    expect(file.people[0].days).toEqual([
      { date: "2026-11-01", timeIn: "08:01", timeOut: "17:03" },
      { date: "2026-11-02", timeIn: "07:58", timeOut: null },
      { date: "2026-11-04", timeIn: "09:00", timeOut: "18:00" },
    ]);
  });
  it("rejects a bad time with a reason and never fixes it", () => {
    expect(file.people[1].days.map((d) => d.date)).toEqual(["2026-11-01", "2026-11-02"]);
    expect(file.people[1].rejected).toEqual([{ date: "2026-11-03", reason: "invalid-time" }]);
  });
  it("rejects a day outside the period", () => {
    const rows = LOGS.map((row) => [...row]);
    rows[3] = ["", "1", "2", "3", "4", "5"]; rows[5][5] = "08:00\n17:00";
    expect(parseScannerLogs(rows)!.people[0].rejected).toEqual([{ date: "2026-11-05", reason: "outside-period" }]);
  });
  it("rolls a day number before the period's first day into the next month", () => {
    const rows = LOGS.map((row) => [...row]);
    rows[1][1] = "2026-11-28 ~ 2026-12-02"; rows[3] = ["", "28", "29", "30", "1"];
    expect(parseScannerLogs(rows)!.people[0].days.map((d) => d.date)).toEqual(["2026-11-28", "2026-11-29", "2026-12-01"]);
  });
  it("does not recognise a sheet with no period or nobody", () => {
    expect(parseScannerLogs([["hello"], ["a", "b"]])).toBeNull();
    expect(parseScannerLogs(LOGS.filter((row) => row[0] !== "ID:" && !/^08|^$/.test(row[1] ?? "x")))).toBeNull();
  });
  it("gives a device number that is not digits no id, so it can never match", () => {
    const rows = LOGS.map((row) => [...row]);
    rows[4][1] = "12-34";
    expect(parseScannerLogs(rows)!.people[0].deviceId).toBeNull();
  });
});

describe("the three file types", () => {
  it(".xls, .xlsx and .csv give the same rows", () => {
    const expected = JSON.stringify(parseScannerLogs(LOGS));
    expect(JSON.stringify(parseScannerLogs(readLogs(workbook("biff8")).cells))).toBe(expected);
    expect(JSON.stringify(parseScannerLogs(readLogs(workbook("xlsx")).cells))).toBe(expected);
    expect(JSON.stringify(parseScannerLogs(readSheets(csv())[0].cells))).toBe(expected);
  });
  it("a workbook without the Attendance Logs sheet has nothing to read there", () => {
    const sheets = readSheets(workbook("xlsx", LOGS, "Summary"));
    expect(sheets.find((sheet) => sheet.name === "Attendance Logs")).toBeUndefined();
  });
  it("something that is not a spreadsheet is refused as unreadable", () => {
    expect(() => readSheets(new Uint8Array(0))).toThrow(UnreadableFile);
  });
});

describe("the Biometric ID matcher", () => {
  const employee = (id: number, name: string, biometricId: string | null, working = true): MatchEmployee => ({ id, employeeNumber: `E${id}`, name, firstName: name.split(" ")[0], biometricId, working });
  const people = parseScannerLogs(LOGS)!.people;

  it("matches a saved number, lists the rest as unlinked, and never matches on the name alone", () => {
    const result = matchPeople(people, [employee(1, "Maria Santos", "101"), employee(2, "Juan Cruz", null), employee(3, "Pedro Reyes", null, false)]);
    expect(result.linked.map((l) => l.employee.id)).toEqual([1]);
    expect(result.unlinked.map((u) => u.deviceId)).toEqual(["102", "999"]);
  });
  it("suggests an Employee only when exactly one without an ID has the first name; the rest need a choice", () => {
    const result = matchPeople(people, [employee(2, "Juan Cruz", null), employee(4, "Pedro Reyes", null), employee(5, "pedro Lim", null)]);
    expect(result.unlinked.find((u) => u.deviceId === "102")?.suggested).toEqual({ employeeId: 2, name: "Juan Cruz" });
    expect(result.unlinked.find((u) => u.deviceId === "999")?.suggested).toBeNull();
    expect(result.unlinked[0].choices.map((c) => c.employeeId)).toEqual([2, 5, 4]);
  });
  it("never suggests someone who already has a Biometric ID", () => {
    const result = matchPeople(people, [employee(2, "Juan Cruz", "555")]);
    expect(result.unlinked.find((u) => u.deviceId === "102")?.suggested).toBeNull();
  });
});

describe("the client's real export layout (November 2026)", () => {
  // Each person prints an "ID / Name" row, then the day numbers, then a row of weekday names, then the punch rows. Names and times here are invented.
  const REAL = [
    ["Attendance Logs", "", "", "", "", "", ""],
    ["Date", "", "2026-11-01 ~ 2026-11-27", "", "", "", ""],
    ["ID", "", "2", "", "Name", "", "ANA"],
    ["1", "2", "3", "4", "5", "6", "7"],
    ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
    ["", "", "08:51", "", "", "", ""],
    ["", "", "", "", "", "", ""],
    ["ID", "", "3", "", "Name", "", "BEN"],
    ["1", "2", "3", "4", "5", "6", "7"],
    ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
    ["", "07:58\n21:23", "07:54\n18:58", "", "", "", ""],
  ];

  it("takes the day numbers under an ID row as that person's, and skips the weekday names", () => {
    const file = parseScannerLogs(REAL)!;
    expect(file.people.map((p) => [p.deviceId, p.firstName, p.days.length, p.rejected.length])).toEqual([["2", "ANA", 1, 0], ["3", "BEN", 2, 0]]);
    expect(file.people[0].days).toEqual([{ date: "2026-11-03", timeIn: "08:51", timeOut: null }]);
    expect(file.people[1].days).toEqual([
      { date: "2026-11-02", timeIn: "07:58", timeOut: "21:23" },
      { date: "2026-11-03", timeIn: "07:54", timeOut: "18:58" },
    ]);
  });
});
