import type { EmployeeDetail, EmployeeSection, GovernmentIds } from "./employees";
import { isAfter, isClockTime } from "./validators/time";
import { parseWorkingDays } from "./validators/weekdays";
import { scheduleSummary } from "./work-schedule";
import { CONTACT_NAME_KEYS } from "./employee-contact";
import { PERSON_NAME_MESSAGE, personNameProblem } from "./validators/person-name";
import { idDigits, idExample, idProblem, type IdKind } from "./government-ids";
import { BIOMETRIC_ID_MAX, biometricIdProblem } from "./validators/biometric-id";
import { CIVIL_STATUSES, EDITABLE_EMPLOYEE_STATUSES, EMPLOYMENT_TYPES, PHILIPPINE_PLACES, PROVINCES, RELATIONSHIPS, SEXES } from "./employee-fields";
import { composeName, splitName } from "./employee-name";
import { DEPARTMENTS } from "./departments";

export type FieldSpec = {
  name: string; label: string; kind?: "text" | "date" | "number" | "textarea" | "select"; required?: boolean; help?: string | ((initial: FormValues) => string);
  /** Still marked required, but a blank is not an error for a record that was saved without it (an old contact with no Last name). */
  optionalWhen?: (initial: FormValues) => boolean;
  /** Draws attention to a gap without blocking the save (an amber border). */
  flagged?: (initial: FormValues, values: FormValues) => boolean;
  /** Placeholder text; for a select, the label of its empty choice. */
  placeholder?: string;
  /** For a select: its choices, which may depend on the form's other values. */
  options?: (values: FormValues) => readonly string[];
  /** Leave the field out of the form, given what the record held when the form opened. */
  hidden?: (initial: FormValues) => boolean;
  /** Takes the whole row of the form's grid. */
  wide?: boolean;
};
const ID_HELP = "Digits only. The dashes are added for you.";
export type EditSection = EmployeeSection | "governmentIds";
export type FormValues = Record<string, string>;
export type FormErrors = Record<string, string>;

/** The one fixed shift: the same hours on every Working day. All three are set together or all are empty. */
export const SHIFT_FIELDS = ["shiftStart", "shiftEnd", "workingDays"] as const;
/**
 * The Work schedule picker holds the three shift values in the form beside the fields: they are not listed in `fields`, so the dialog draws
 * the picker for them instead of three inputs. Its help lines are Figma's.
 */
export const SCHEDULE_HELP = {
  chips: (preset: string | null) => preset && preset !== "Custom" ? `${preset} · counted from these days. Choose Custom to pick other days.` : "Tap the days this Employee works. The business has no night shifts.",
  start: "Used by Performance to score Punctuality.",
  end: "Used by Performance to score Full shift.",
};
export const SHIFT_ORDER_MESSAGE = "Shift end must be after shift start. Overnight shifts are not supported yet.";
export const NO_SHIFT_NOTICE = "An employee with no shift is not scored in Performance until HR sets one.";

/** True while all three shift fields are empty, so the no-shift notice shows only then and follows what HR types. A half-filled shift gets field errors instead. */
export const hasNoShift = (values: FormValues) => SHIFT_FIELDS.every((name) => (values[name] ?? "").trim() === "");

/** An emergency contact saved as one name before the split: it has a First name and no Last name yet. */
export const isLegacyContact = (initial: FormValues) => !!initial.firstName?.trim() && !initial.lastName?.trim();
const ON_ID = "As on the contact's ID.";
/** The Personal section's name parts: the form shows them, but the Employee's name is saved whole as `name`. */
export const NAME_PART_KEYS = ["firstName", "middleName", "lastName"] as const;

export const helpFor = (field: FieldSpec, initial: FormValues) => (typeof field.help === "function" ? field.help(initial) : field.help);

export const SECTION_FORMS: Record<EditSection, { title: string; fields: FieldSpec[]; effectiveDate?: boolean; notice?: string; noticeWhen?: (values: FormValues) => boolean; footnote?: string }> = {
  personal: { title: "Personal information", fields: [
    { name: "firstName", label: "First name", required: true }, { name: "middleName", label: "Middle name (optional)", placeholder: "Optional" },
    { name: "lastName", label: "Last name", required: true, optionalWhen: initial => !initial.lastName?.trim() && !!initial.firstName?.trim(), help: initial => (initial.firstName?.trim() && !initial.lastName?.trim() ? "Saved earlier as one name. Add the last name when you have it." : "") },
    { name: "birthday", label: "Birthday", kind: "date" },
    { name: "sex", label: "Sex", kind: "select", options: () => SEXES, placeholder: "Choose sex" },
    { name: "civilStatus", label: "Civil status", kind: "select", options: () => CIVIL_STATUSES, placeholder: "Choose civil status" }, { name: "mobile", label: "Mobile" },
    { name: "email", label: "Email", required: true },
    { name: "addressStreet", label: "House no. and street", wide: true },
    { name: "addressBarangay", label: "Barangay", kind: "select", options: () => [], placeholder: "Choose a barangay" },
    { name: "addressProvince", label: "Province", kind: "select", options: () => PROVINCES, placeholder: "Choose a province" },
    { name: "addressCity", label: "City / municipality", kind: "select", options: v => PHILIPPINE_PLACES[v.addressProvince] ?? [], placeholder: "Choose a city or municipality" },
    { name: "addressZip", label: "ZIP code" },
  ] },
  employment: { title: "Employment", effectiveDate: true, notice: NO_SHIFT_NOTICE, noticeWhen: hasNoShift, footnote: "Saved to the employee history.", fields: [
    { name: "position", label: "Position", required: true }, { name: "department", label: "Department", kind: "select", options: () => DEPARTMENTS, placeholder: "Not set" },
    { name: "branch", label: "Branch", required: true }, { name: "employmentType", label: "Employment type", required: true, kind: "select", options: () => EMPLOYMENT_TYPES, placeholder: "Choose an employment type" },
    { name: "startDate", label: "Start date", kind: "date", required: true }, { name: "probationEndDate", label: "Probation ends", kind: "date" },
    { name: "reportsTo", label: "Reports to", required: true },
    { name: "biometricId", label: "Biometric ID", placeholder: "Optional", help: `Digits only, up to ${BIOMETRIC_ID_MAX}. The number the scanner uses for this person; one Employee per number.` },
    // Onboarding is left only by activation, so the status can be set only once the person has started.
    { name: "status", label: "Status", kind: "select", required: true, options: () => EDITABLE_EMPLOYEE_STATUSES, hidden: initial => !initial.status || initial.status === "Onboarding" },
  ] },
  emergencyContact: { title: "Emergency contact", fields: [
    { name: "firstName", label: "First name", required: true, wide: true, help: initial => (isLegacyContact(initial) ? "Saved earlier as one name. Edit it, then add the last name." : ON_ID) },
    { name: "middleName", label: "Middle name (optional)", placeholder: "Optional", wide: true, help: "Leave blank if none." },
    { name: "lastName", label: "Last name", required: true, wide: true, optionalWhen: isLegacyContact, flagged: (initial, values) => isLegacyContact(initial) && !(values.lastName ?? "").trim(),
      placeholder: "Last name", help: initial => (isLegacyContact(initial) ? "Add the last name when you have it." : ON_ID) },
    { name: "relationship", label: "Relationship", kind: "select", wide: true, options: () => RELATIONSHIPS, placeholder: "Choose a relationship", help: "For example Mother, Spouse, Sibling." },
    { name: "mobile", label: "Mobile", wide: true },
  ] },
  governmentIds: { title: "Government IDs", fields: [
    { name: "sss", label: "SSS number", placeholder: idExample("sss"), help: ID_HELP }, { name: "philhealth", label: "PhilHealth number", placeholder: idExample("philhealth"), help: ID_HELP },
    { name: "pagibigMid", label: "Pag-IBIG MID", placeholder: idExample("pagibigMid"), help: ID_HELP }, { name: "tin", label: "TIN", placeholder: idExample("tin"), help: ID_HELP },
  ] },
  contract: { title: "Contract", effectiveDate: true, fields: [{ name: "monthlyPay", label: "Monthly pay (₱)", kind: "number", required: true }] },
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (v: string) => DATE.test(v) && new Date(v).toISOString().slice(0, 10) === v;

export const ADDRESS_FIELDS = ["addressStreet", "addressBarangay", "addressProvince", "addressCity", "addressZip"];
/** The fields a form shows: hidden ones depend on the record as it was when the form opened. */
export const visibleFields = (section: EditSection, initial: FormValues) => SECTION_FORMS[section].fields.filter(f => !f.hidden?.(initial));
/** A select's choices, keeping a value saved before the list existed so that editing another field never forces a change. */
export function selectOptions(field: FieldSpec, values: FormValues, initial: FormValues): string[] {
  const options = [...(field.options?.(values) ?? [])];
  const saved = initial[field.name];
  if (saved && !options.includes(saved) && values[field.name] === saved) options.unshift(saved);
  return options;
}

/** Mirrors the server's rules so errors appear inline before a request is sent; the server still has the final say. */
export function validateSection(section: EditSection, values: FormValues, today: string, initial: FormValues = {}): FormErrors {
  const errors: FormErrors = {};
  for (const field of visibleFields(section, initial)) {
    const value = (values[field.name] ?? "").trim();
    if (!value) { if (field.required && !field.optionalWhen?.(initial)) errors[field.name] = `${field.label.replace(" (₱)", "")} is required.`; continue; }
    if (value.length > (section === "governmentIds" ? 100 : 1000)) errors[field.name] = "Too long.";
    else if (section === "governmentIds") { const problem = idProblem(field.name as IdKind, value); if (problem) errors[field.name] = problem; }
    if (field.kind === "date" && !validDate(value)) errors[field.name] = "Enter a valid date.";
    else if (field.name === "birthday" && value > today) errors[field.name] = "Birthday can't be in the future.";
    if ((section === "emergencyContact" && (CONTACT_NAME_KEYS as readonly string[]).includes(field.name)) || (section === "personal" && (NAME_PART_KEYS as readonly string[]).includes(field.name))) {
      const problem = personNameProblem(value);
      if (problem) errors[field.name] = problem === "too-long" ? "Too long." : PERSON_NAME_MESSAGE;
    }
    if (field.name === "biometricId") { const problem = biometricIdProblem(value); if (problem) errors[field.name] = problem; }
    if (field.name === "mobile" && !/^(09|\+639)\d{9}$/.test(value)) errors[field.name] = "Use 09XXXXXXXXX or +639XXXXXXXXX.";
    if (field.name === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) errors[field.name] = "Enter a valid email address.";
    if (field.kind === "number" && !(/^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 2147483647)) errors[field.name] = "Enter a whole peso amount of at least 1.";
    if (field.name === "addressZip" && !/^\d{4}$/.test(value)) errors[field.name] = "Use the 4-digit ZIP code.";
    if (field.kind === "select" && field.name !== "relationship" && field.name !== "addressBarangay" && value !== initial[field.name] && !selectOptions(field, values, initial).includes(value)) errors[field.name] = `Choose a ${field.label.toLowerCase()}.`;
    if (field.name === "relationship" && !(RELATIONSHIPS as readonly string[]).includes(value) && value !== initial.relationship) errors[field.name] = "Choose a relationship.";
  }
  if (section === "personal") {
    const province = (values.addressProvince ?? "").trim(), city = (values.addressCity ?? "").trim();
    if (province && !city) errors.addressCity = "Choose a city or municipality.";
    if (city && !province) errors.addressProvince = "Choose a province.";
  }
  if (section === "employment") Object.assign(errors, shiftErrors(values));
  const effective = (values.effectiveDate ?? "").trim();
  if (SECTION_FORMS[section].effectiveDate && effective && !validDate(effective)) errors.effectiveDate = "Enter a valid date.";
  return errors;
}

/**
 * The shift is all or nothing: once any of the three is filled, the other two are needed, each must be valid, and the end must be after
 * the start. An Employee with no shift is allowed (they are simply not scored), so an empty shift is not an error.
 */
function shiftErrors(values: FormValues): FormErrors {
  const [start, end, days] = SHIFT_FIELDS.map((name) => (values[name] ?? "").trim());
  const errors: FormErrors = {};
  if (!start && !end && !days) return errors;
  if (!start) errors.shiftStart = "Enter a shift start."; else if (!isClockTime(start)) errors.shiftStart = "Enter a valid time.";
  if (!end) errors.shiftEnd = "Enter a shift end."; else if (!isClockTime(end)) errors.shiftEnd = "Enter a valid time.";
  if (!days || !parseWorkingDays(days)) errors.workingDays = "Choose at least one working day.";
  if (isClockTime(start) && isClockTime(end) && !isAfter(end, start)) errors.shiftEnd = SHIFT_ORDER_MESSAGE;
  return errors;
}

/**
 * Only fields the user changed are sent, so history and audit record real changes. Empty optional fields become null.
 * The address goes as a whole when any part of it changed, so the server can check the city against the province.
 */
export function sectionPayload(section: EditSection, values: FormValues, initial: FormValues): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  const changed = (name: string) => (values[name] ?? "").trim() !== (initial[name] ?? "").trim();
  const addressChanged = section === "personal" && ADDRESS_FIELDS.some(changed);
  for (const field of visibleFields(section, initial)) {
    const value = (values[field.name] ?? "").trim();
    if (section === "personal" && (NAME_PART_KEYS as readonly string[]).includes(field.name)) continue;
    if (section !== "governmentIds" && !changed(field.name) && !(addressChanged && ADDRESS_FIELDS.includes(field.name))) continue;
    payload[field.name] = field.kind === "number" ? Number(value) : section === "governmentIds" && value && !idProblem(field.name as IdKind, value) ? idDigits(value) : value || null;
  }
  // The name is saved whole: when any part changed, the three parts are put together again.
  if (section === "personal" && NAME_PART_KEYS.some(changed)) {
    payload.name = composeName({ firstName: values.firstName ?? "", middleName: values.middleName ?? "", lastName: values.lastName ?? "" });
  }
  // The shift travels whole: if any part changed, all three are sent, and three empty values clear it.
  if (section === "employment" && SHIFT_FIELDS.some((name) => (values[name] ?? "").trim() !== (initial[name] ?? "").trim())) {
    payload.shiftStart = (values.shiftStart ?? "").trim() || null;
    payload.shiftEnd = (values.shiftEnd ?? "").trim() || null;
    payload.workingDays = parseWorkingDays(values.workingDays ?? "");
    // The stored schedule text follows a new shift, so the Employment card and the history read the same days and hours.
    if (payload.shiftStart && payload.shiftEnd && payload.workingDays) {
      payload.schedule = scheduleSummary({ days: payload.workingDays as number[], start: payload.shiftStart as string, end: payload.shiftEnd as string });
    }
  }
  return payload;
}

export function initialValues(section: EditSection, employee: EmployeeDetail): FormValues {
  const pick = (source: Record<string, unknown>) => Object.fromEntries(SECTION_FORMS[section].fields.map(f => [f.name, source[f.name] == null ? "" : String(source[f.name])]));
  switch (section) {
    case "personal": {
      const { address, homeAddress } = employee.personal;
      const structured = Object.values(address).some(Boolean);
      // An address saved before the structured fields lands in the street line, so it is kept until someone tidies it.
      return pick({ ...employee.personal, ...splitName(employee.personal.name), addressStreet: structured ? address.street : homeAddress, addressBarangay: address.barangay,
        addressCity: address.city, addressProvince: address.province, addressZip: address.zip });
    }
    case "employment": {
      const { employment } = employee;
      const shift = { shiftStart: employment.shiftStart, shiftEnd: employment.shiftEnd, workingDays: employment.workingDays?.join(",") };
      // The stored schedule text is not a field of its own any more, but the form keeps it: it is what the card shows until a shift is set.
      return { ...pick({ ...employment, employmentType: employee.contract.contractType }), schedule: employment.schedule ?? "", ...Object.fromEntries(Object.entries(shift).map(([k, v]) => [k, v ?? ""])) };
    }
    case "emergencyContact": return pick(typeof employee.emergencyContact === "string" ? {} : employee.emergencyContact);
    case "contract": return pick("monthlyPay" in employee.contract ? { monthlyPay: employee.contract.monthlyPay } : {});
    case "governmentIds": return pick({});
  }
}

export const idsToValues = (ids: Partial<GovernmentIds>): FormValues => Object.fromEntries(Object.entries(ids).map(([k, v]) => [k, v ?? ""]));
