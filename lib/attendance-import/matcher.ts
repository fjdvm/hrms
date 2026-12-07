import type { ScannerPerson } from "./scanner-parser";

/** What the matcher needs to know about an Employee. */
export type MatchEmployee = { id: number; employeeNumber: string; name: string; firstName: string | null; biometricId: string | null; working: boolean };
export type Suggestion = { employeeId: number; name: string };
/** A device number the system does not know yet, with the first name the file prints beside it. */
export type UnlinkedPerson = {
  deviceId: string;
  firstName: string;
  days: number;
  /** Pre-selected only when exactly one Employee without a Biometric ID has this first name; HR still confirms. */
  suggested: Suggestion | null;
  /** Everyone HR may choose from for this number. */
  choices: Suggestion[];
};
export type Matching = {
  /** People whose device number is saved on an Employee. */
  linked: { person: ScannerPerson; employee: MatchEmployee }[];
  unlinked: UnlinkedPerson[];
  /** People whose printed number is not one a Biometric ID can be; their days are rejected. */
  unusable: ScannerPerson[];
};

/** Case, accents and spacing never decide a match, but only the first name is compared: the name never links anyone on its own. */
const key = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
/** Employees keep one full name, so the first name is its first word. */
const firstNameOf = (employee: MatchEmployee) => key(employee.firstName ?? employee.name.split(" ")[0] ?? "");

/**
 * Matches the file's people to Employees by Biometric ID only. A number nobody holds is listed as unlinked, with the Employees who
 * have no Biometric ID yet as choices and, when exactly one of them has the printed first name, that Employee as the suggestion.
 * Nothing is linked here: a suggestion is a pre-selection for HR to confirm or change.
 */
export function matchPeople(people: readonly ScannerPerson[], employees: readonly MatchEmployee[]): Matching {
  const byId = new Map(employees.filter((employee) => employee.biometricId).map((employee) => [employee.biometricId as string, employee]));
  const open = employees.filter((employee) => employee.working && !employee.biometricId);
  const choices: Suggestion[] = open.map((employee) => ({ employeeId: employee.id, name: employee.name })).sort((a, b) => a.name.localeCompare(b.name));
  const result: Matching = { linked: [], unlinked: [], unusable: [] };
  const seen = new Set<string>();
  for (const person of people) {
    if (person.deviceId === null) { result.unusable.push(person); continue; }
    const employee = byId.get(person.deviceId);
    if (employee) { result.linked.push({ person, employee }); continue; }
    if (seen.has(person.deviceId)) continue;
    seen.add(person.deviceId);
    const same = open.filter((candidate) => person.firstName && firstNameOf(candidate) === key(person.firstName));
    result.unlinked.push({
      deviceId: person.deviceId, firstName: person.firstName, days: person.days.length + person.rejected.length,
      suggested: same.length === 1 ? { employeeId: same[0].id, name: same[0].name } : null, choices,
    });
  }
  return result;
}
