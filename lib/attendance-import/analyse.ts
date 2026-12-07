import { coverageOf, validateRows, type Coverage, type RawAttendanceRow, type RejectedRow, type UsableRow } from "../performance-attendance-rows";
import { matchPeople, type MatchEmployee, type Matching, type UnlinkedPerson } from "./matcher";
import type { ScannerFile } from "./scanner-parser";

/** What HR decided on the link step: a device number tied to an Employee, or left alone. */
export type LinkChoice = { deviceId: string; employeeId: number };
export type Decisions = { links: LinkChoice[]; skipUnlinked: boolean };

export const REJECTED_SHOWN = 50;
/** Why a day is left out of the import. The first two are file-storage-free reasons the parser found; the rest come from the checks every import goes through. */
export type RejectionReason = "outside-period" | "invalid-time" | "invalid-date" | "unlinked" | "invalid-biometric-id" | "duplicate-in-batch";
export type RejectedDay = { deviceId: string | null; date: string | null; reason: RejectionReason };

export type Analysis = {
  file: { from: string; to: string; people: number };
  matching: Matching;
  /** Rows ready to save, by Employee id. */
  usable: UsableRow[];
  rejected: RejectedDay[];
  /** Days with a time-in and no time-out. */
  openDays: number;
  coverage: Coverage;
};

/**
 * Applies HR's decisions to what the file holds and says what would be saved and what rejected, with reasons. Pure. Rows are matched by
 * Biometric ID only: `stored` is what the Employees already have, `links` adds this import's confirmed choices, and a number still
 * unlinked is rejected (counted per day) when HR chose to skip it. Nothing is saved here.
 */
export function analyse(file: ScannerFile, employees: readonly MatchEmployee[], decisions: Decisions): Analysis {
  const chosen = new Map(decisions.links.map((link) => [link.deviceId, link.employeeId]));
  const withLinks = employees.map((employee) => {
    const device = [...chosen].find(([, id]) => id === employee.id)?.[0];
    return device && !employee.biometricId ? { ...employee, biometricId: device } : employee;
  });
  const matching = matchPeople(file.people, withLinks);
  const rejected: RejectedDay[] = [];
  const raw: (RawAttendanceRow & { deviceId: string })[] = [];

  for (const person of file.people) for (const bad of person.rejected) rejected.push({ deviceId: person.deviceId, date: bad.date, reason: bad.reason });
  for (const { person, employee } of matching.linked) {
    for (const day of person.days) raw.push({ employeeNumber: employee.employeeNumber, date: day.date, timeIn: day.timeIn, timeOut: day.timeOut, deviceId: person.deviceId as string });
  }
  for (const person of matching.unusable) for (const day of person.days) rejected.push({ deviceId: null, date: day.date, reason: "invalid-biometric-id" });
  const unlinkedIds = new Set(matching.unlinked.map((person) => person.deviceId));
  for (const person of file.people) if (person.deviceId && unlinkedIds.has(person.deviceId)) for (const day of person.days) rejected.push({ deviceId: person.deviceId, date: day.date, reason: "unlinked" });

  const byNumber = new Map(withLinks.map((employee) => [employee.employeeNumber.toLowerCase(), { id: employee.id, employeeNumber: employee.employeeNumber }]));
  const checked = validateRows(raw, byNumber);
  const usable = checked.usable;
  for (const row of checked.rejected as RejectedRow[]) {
    rejected.push({ deviceId: raw[row.row - 1]?.deviceId ?? null, date: raw[row.row - 1]?.date ?? null, reason: row.reason === "duplicate-in-batch" ? "duplicate-in-batch" : "invalid-time" });
  }
  return {
    file: { from: file.from, to: file.to, people: file.people.length },
    matching, usable, rejected,
    openDays: usable.filter((row) => row.timeOut === null).length,
    coverage: coverageOf(usable.map((row) => row.date), { from: file.from, to: file.to }),
  };
}

export type { UnlinkedPerson };
