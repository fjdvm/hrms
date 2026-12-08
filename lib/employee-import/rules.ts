import { dateText } from "../attendance-import/column-mapping";
import { biometricIdProblem, BIOMETRIC_ID_MESSAGE, BIOMETRIC_ID_TAKEN_MESSAGE } from "../validators/biometric-id";
import { emailProblem, phoneProblem, EMAIL_MESSAGE, PHONE_MESSAGE } from "../validators/contact";
import { PERSON_NAME_MESSAGE, personNameProblem } from "../validators/person-name";
import { cleanText, hasControlCharacters, matchKey } from "../validators/text";
import type { WorkSchedule } from "../work-schedule";
import { EXAMPLE_NUMBER, type RawRow } from "./headings";
import { parseShift } from "./shift";

/** What a row is checked against: the values HRMS knows, and today's date (Manila). */
export type Known = {
  branches: readonly string[];
  positions: readonly string[];
  /** Employee numbers and Biometric IDs already in HRMS; numbers compared ignoring case and spaces. */
  employeeNumbers: ReadonlySet<string>;
  biometricIds: ReadonlySet<string>;
  today: string;
};
/** One row that passed every rule, in the form it is saved. */
export type ReadyRow = {
  line: number; employeeNumber: string; firstName: string; middleName: string | null; lastName: string; fullName: string; email: string; phone: string | null;
  branch: string; position: string; status: "Probationary" | "Regular"; startDate: string; probationEndDate: string | null; biometricId: string | null; shift: WorkSchedule | null;
  /** The cells as they were in the file, kept so a row that could not be saved can still be given back to HR. */
  raw: RawRow;
};
export type Rejection = { line: number; reason: string };
/** A rejected row with its original cells, for the rejected-rows file. */
export type RejectedRow = Rejection & { values: RawRow };
export type Checked = { total: number; ready: ReadyRow[]; rejected: RejectedRow[]; withoutBiometricId: number };

export const IMPORT_STATUSES = ["Probationary", "Regular"] as const;
export const ALREADY_EXISTS = "Already exists";
const NUMBER = /^[A-Za-z0-9][A-Za-z0-9-]{0,29}$/;
const SHIFT_HELP = "Write the shift as days then times, like Mon-Fri 08:00-17:00.";
const SHOWN = 8;
const choices = (values: readonly string[]) => `${values.slice(0, SHOWN).join(", ")}${values.length > SHOWN ? ", …" : ""}`;
const allowed = (label: string, values: readonly string[]) => (values.length ? `${label} must be one of: ${choices(values)}.` : `${label} has no allowed values yet.`);
const canonical = (values: readonly string[], cell: string) => values.find((value) => matchKey(value) === matchKey(cell)) ?? null;

type Parsed = Omit<ReadyRow, "line" | "raw">;

/** The first rule a row breaks, in plain words, or the row ready to save. Everything is checked, never repaired. */
function checkRow(raw: RawRow, known: Known): string | Parsed {
  const text = (value: string) => cleanText(value);
  const employeeNumber = text(raw.employeeNumber);
  if (!employeeNumber) return "Employee number is empty.";
  if (matchKey(employeeNumber) === matchKey(EXAMPLE_NUMBER)) return "This is the example row from the template. Delete it before importing.";
  if (!NUMBER.test(employeeNumber)) return "Employee number can only have letters, digits and dashes (up to 30).";
  if (known.employeeNumbers.has(matchKey(employeeNumber))) return ALREADY_EXISTS;

  const [firstName, middleName, lastName] = [text(raw.firstName), text(raw.middleName), text(raw.lastName)];
  if (!firstName || !lastName) return `${!firstName ? "First" : "Last"} name is empty.`;
  if ([firstName, middleName, lastName].some((part) => personNameProblem(part) !== null)) return `Name: ${PERSON_NAME_MESSAGE}`;

  const email = text(raw.email);
  if (emailProblem(email)) return EMAIL_MESSAGE;
  const phone = text(raw.phone);
  if (phone && phoneProblem(phone)) return PHONE_MESSAGE;

  const branch = canonical(known.branches, raw.branch);
  if (!branch) return allowed("Branch", known.branches);
  const position = canonical(known.positions, raw.position);
  if (!position) return allowed("Position", known.positions);
  const status = IMPORT_STATUSES.find((item) => matchKey(item) === matchKey(raw.status));
  if (!status) return allowed("Status", IMPORT_STATUSES);

  const startDate = dateText(raw.startDate);
  if (!startDate) return "Start date must be a real date written like 2026-03-16.";
  if (startDate > known.today) return "Start date is in the future.";
  const probationText = text(raw.probationEndDate);
  const probationEndDate = probationText ? dateText(probationText) : null;
  if (probationText && !probationEndDate) return "Probation end date must be a real date written like 2026-09-16.";
  if (probationEndDate && probationEndDate < startDate) return "Probation end date is before the start date.";

  const biometricText = text(raw.biometricId);
  if (biometricText && (biometricIdProblem(biometricText) || hasControlCharacters(biometricText))) return BIOMETRIC_ID_MESSAGE;
  if (biometricText && known.biometricIds.has(biometricText)) return BIOMETRIC_ID_TAKEN_MESSAGE;

  const shiftText = text(raw.shift);
  const shift = shiftText ? parseShift(shiftText) : null;
  if (shiftText && !shift) return SHIFT_HELP;

  return {
    employeeNumber, firstName, middleName: middleName || null, lastName, fullName: [firstName, middleName, lastName].filter(Boolean).join(" "), email, phone: phone || null,
    branch, position, status, startDate, probationEndDate, biometricId: biometricText || null, shift,
  };
}

/**
 * Every row of the file against the rules. A row is rejected for one reason, the first it breaks. A number or Biometric ID that appears
 * twice in the file keeps its first row and rejects the later ones, so the same file always gives the same answer.
 */
export function checkRows(rows: readonly RawRow[], known: Known): Checked {
  const ready: ReadyRow[] = [];
  const rejected: RejectedRow[] = [];
  const numbers = new Set<string>();
  const biometrics = new Set<string>();
  rows.forEach((raw, index) => {
    const line = index + 1;
    const result = checkRow(raw, known);
    const reject = (reason: string) => void rejected.push({ line, reason, values: raw });
    if (typeof result === "string") return reject(result);
    if (numbers.has(matchKey(result.employeeNumber))) return reject("Employee number appears twice in the file.");
    if (result.biometricId && biometrics.has(result.biometricId)) return reject("Biometric ID appears twice in the file.");
    numbers.add(matchKey(result.employeeNumber));
    if (result.biometricId) biometrics.add(result.biometricId);
    ready.push({ line, ...result, raw });
  });
  return { total: rows.length, ready, rejected, withoutBiometricId: ready.filter((row) => !row.biometricId).length };
}
