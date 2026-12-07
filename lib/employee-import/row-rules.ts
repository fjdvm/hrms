import { dateText } from "../attendance-import/column-mapping";
import { WORKING_STATUSES } from "../employee-fields";
import { biometricIdProblem } from "../validators/biometric-id";
import { PERSON_NAME_MESSAGE, personNameProblem } from "../validators/person-name";
import { cleanText, hasControlCharacters, matchKey } from "../validators/text";
import type { AllowedValues, ShiftOption, Taken } from "./allowed-values";
import type { ColumnKey, RawRow } from "./columns";

export const EMPLOYEE_NUMBER = /^[A-Za-z0-9][A-Za-z0-9-]{0,29}$/;
export const MOBILE = /^(09|\+639)\d{9}$/;
export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMAIL_MAX = 254;
/** How many allowed values a message lists before pointing to the template's Notes sheet. */
export const LISTED_VALUES = 15;

export type ReadyRow = {
  rowNumber: number; employeeNumber: string; fullName: string; email: string; phone: string | null; branch: string; position: string;
  status: (typeof WORKING_STATUSES)[number]; startDate: string; probationEndDate: string | null; biometricId: string | null; shift: ShiftOption;
};
export type Rejection = { rowNumber: number; reasons: string[]; values: Record<ColumnKey, string> };
export type Checked = { ready: ReadyRow[]; rejected: Rejection[]; withoutBiometricId: number };

const allowedList = (values: readonly string[]) =>
  values.length === 0 ? "none are set up yet" : values.length > LISTED_VALUES ? `${values.slice(0, LISTED_VALUES).join(", ")} and ${values.length - LISTED_VALUES} more (see the Notes sheet of the template)` : values.join(", ");

/** The value HRMS holds that this text names (ignoring case and extra spaces, and the dash style for a shift), or undefined. */
const pick = <T>(options: readonly T[], text: string, nameOf: (option: T) => string) => {
  const key = matchKey(text).replace(/[–—]/g, "-");
  return options.find((option) => matchKey(nameOf(option)).replace(/[–—]/g, "-") === key);
};

type Result<T> = { ok: true; value: T } | { ok: false; reason: string };
const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const bad = (reason: string): Result<never> => ({ ok: false, reason });

function nameOf(label: string, text: string, required: boolean): Result<string | null> {
  const value = cleanText(text);
  if (!value) return required ? bad(`${label} is required.`) : ok(null);
  const problem = personNameProblem(value);
  return problem ? bad(problem === "too-long" ? `${label} is too long.` : `${label}: ${PERSON_NAME_MESSAGE}`) : ok(value);
}

function dateOf(label: string, text: string): Result<string | null> {
  if (!text.trim()) return ok(null);
  const date = dateText(text);
  return date ? ok(date) : bad(`${label} must be a real date written as YYYY-MM-DD.`);
}

/**
 * Every rule for one row, so a row lists all of its problems at once. Nothing is repaired: a value is accepted as written (apart from extra
 * spaces) or refused with a reason. Pure: the Employees' numbers and Biometric IDs, and what the file already used, come in as data.
 */
function checkRow(row: RawRow, allowed: AllowedValues, taken: Taken, today: string, seen: { numbers: Set<string>; biometricIds: Set<string> }): { ready?: ReadyRow; reasons: string[] } {
  const { values } = row;
  const reasons: string[] = [];
  const need = <T>(result: Result<T>): T | undefined => { if (result.ok) return result.value; reasons.push(result.reason); return undefined; };

  const rawNumber = cleanText(values.employeeNumber);
  let employeeNumber: string | undefined;
  if (!rawNumber) reasons.push("Employee number is required.");
  else if (!EMPLOYEE_NUMBER.test(rawNumber)) reasons.push("Employee number can only have letters, digits and hyphens, up to 30.");
  else if (taken.employeeNumbers.has(rawNumber.toUpperCase())) reasons.push("Already exists.");
  else if (seen.numbers.has(rawNumber.toUpperCase())) reasons.push("This employee number appears more than once in the file.");
  else employeeNumber = rawNumber;

  const first = need(nameOf("First name", values.firstName, true));
  const middle = need(nameOf("Middle name", values.middleName, false));
  const last = need(nameOf("Last name", values.lastName, true));

  const email = cleanText(values.email);
  if (!email) reasons.push("Email is required.");
  else if (email.length > EMAIL_MAX || hasControlCharacters(email) || !EMAIL.test(email)) reasons.push("Enter a valid email address.");

  const phone = cleanText(values.phone);
  if (phone && !MOBILE.test(phone)) reasons.push("Phone: use 09XXXXXXXXX or +639XXXXXXXXX.");

  const branchText = cleanText(values.branch);
  const branch = branchText ? pick(allowed.branches, branchText, (value) => value) : undefined;
  if (!branchText) reasons.push("Branch is required.");
  else if (!branch) reasons.push(`Branch is not one HRMS has. Allowed: ${allowedList(allowed.branches)}.`);

  const positionText = cleanText(values.position);
  const position = positionText ? pick(allowed.positions, positionText, (value) => value) : undefined;
  if (!positionText) reasons.push("Position is required.");
  else if (!position) reasons.push(`Position is not one HRMS has. Allowed: ${allowedList(allowed.positions)}.`);

  const statusText = cleanText(values.status);
  const status = statusText ? pick(WORKING_STATUSES, statusText, (value) => value) : undefined;
  if (!statusText) reasons.push("Status is required.");
  else if (!status) reasons.push(`Status must be ${WORKING_STATUSES.join(" or ")}.`);

  const startDate = need(dateOf("Start date", values.startDate)) ?? undefined;
  if (!values.startDate.trim()) reasons.push("Start date is required.");
  else if (startDate && startDate > today) reasons.push("Start date can't be in the future. Future hires go through Onboarding.");

  const probationEndDate = need(dateOf("Probation end date", values.probationEndDate)) ?? null;
  if (probationEndDate && startDate && probationEndDate < startDate) reasons.push("Probation end date can't be before the start date.");
  if (status === "Probationary" && !values.probationEndDate.trim()) reasons.push("A Probationary Employee needs a probation end date.");

  const biometricText = cleanText(values.biometricId);
  let biometricId: string | null = null;
  if (biometricText) {
    const problem = biometricIdProblem(biometricText);
    if (problem) reasons.push(problem);
    else if (taken.biometricIds.has(biometricText)) reasons.push("Biometric ID already belongs to another Employee.");
    else if (seen.biometricIds.has(biometricText)) reasons.push("This Biometric ID appears more than once in the file.");
    else biometricId = biometricText;
  }

  const shiftText = cleanText(values.shift);
  const shift = shiftText ? pick(allowed.shifts, shiftText, (option) => option.label) : undefined;
  if (!shiftText) reasons.push("Shift is required.");
  else if (!shift) reasons.push(`Shift is not one HRMS has. Allowed: ${allowedList(allowed.shifts.map((option) => option.label))}.`);

  // Whatever the row claimed is remembered so a second row cannot reuse it, even when this row is rejected for another reason.
  if (rawNumber && EMPLOYEE_NUMBER.test(rawNumber)) seen.numbers.add(rawNumber.toUpperCase());
  if (biometricText && !biometricIdProblem(biometricText)) seen.biometricIds.add(biometricText);

  if (reasons.length > 0 || !employeeNumber || !first || !last || !branch || !position || !status || !startDate || !shift) return { reasons };
  return {
    reasons,
    ready: { rowNumber: row.rowNumber, employeeNumber, fullName: [first, middle, last].filter(Boolean).join(" "), email, phone: phone || null, branch, position,
      status, startDate, probationEndDate, biometricId, shift },
  };
}

/** Checks every row. The first row to use an employee number or Biometric ID keeps it; a later row with the same one is rejected. */
export function checkRows(rows: readonly RawRow[], allowed: AllowedValues, taken: Taken, today: string): Checked {
  const seen = { numbers: new Set<string>(), biometricIds: new Set<string>() };
  const ready: ReadyRow[] = [];
  const rejected: Rejection[] = [];
  for (const row of rows) {
    const result = checkRow(row, allowed, taken, today, seen);
    if (result.ready) ready.push(result.ready);
    else rejected.push({ rowNumber: row.rowNumber, reasons: result.reasons, values: row.values });
  }
  return { ready, rejected, withoutBiometricId: ready.filter((row) => !row.biometricId).length };
}
