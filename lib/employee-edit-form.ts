import type { EmployeeDetail, EmployeeSection, GovernmentIds } from "./employees";
import { isAfter, isClockTime } from "./validators/time";
import { parseWorkingDays } from "./validators/weekdays";
import { EDITABLE_EMPLOYEE_STATUSES, PHILIPPINE_PLACES, PROVINCES, RELATIONSHIPS } from "./employee-fields";

export type FieldSpec = {
  name: string; label: string; kind?: "text" | "date" | "number" | "textarea" | "time" | "days" | "select"; required?: boolean; help?: string;
  /** Placeholder text; for a select, the label of its empty choice. */
  placeholder?: string;
  /** For a select: its choices, which may depend on the form's other values. */
  options?: (values: FormValues) => readonly string[];
  /** Leave the field out of the form, given what the record held when the form opened. */
  hidden?: (initial: FormValues) => boolean;
  /** Takes the whole row of the form's grid. */
  wide?: boolean;
};
export type EditSection = EmployeeSection | "governmentIds";
export type FormValues = Record<string, string>;
export type FormErrors = Record<string, string>;

/** The one fixed shift: the same hours on every Working day. All three are set together or all are empty. */
export const SHIFT_FIELDS = ["shiftStart", "shiftEnd", "workingDays"] as const;
export const SHIFT_ORDER_MESSAGE = "Shift end must be after shift start. Overnight shifts are not supported yet.";
export const NO_SHIFT_NOTICE = "An employee with no shift is not scored in Performance until HR sets one.";

/** True while all three shift fields are empty, so the no-shift notice shows only then and follows what HR types. A half-filled shift gets field errors instead. */
export const hasNoShift = (values: FormValues) => SHIFT_FIELDS.every((name) => (values[name] ?? "").trim() === "");

export const SECTION_FORMS: Record<EditSection, { title: string; fields: FieldSpec[]; effectiveDate?: boolean; notice?: string; noticeWhen?: (values: FormValues) => boolean; footnote?: string }> = {
  personal: { title: "Personal information", fields: [
    { name: "name", label: "Full name", required: true }, { name: "birthday", label: "Birthday", kind: "date" },
    { name: "sex", label: "Sex" }, { name: "civilStatus", label: "Civil status" }, { name: "mobile", label: "Mobile" },
    { name: "email", label: "Email", required: true },
    { name: "addressStreet", label: "House no. and street", wide: true },
    { name: "addressBarangay", label: "Barangay" },
    { name: "addressProvince", label: "Province", kind: "select", options: () => PROVINCES, placeholder: "Choose a province" },
    { name: "addressCity", label: "City / municipality", kind: "select", options: v => PHILIPPINE_PLACES[v.addressProvince] ?? [], placeholder: "Choose a city or municipality" },
    { name: "addressZip", label: "ZIP code" },
  ] },
  employment: { title: "Employment", effectiveDate: true, notice: NO_SHIFT_NOTICE, noticeWhen: hasNoShift, footnote: "Saved to the employee history.", fields: [
    { name: "position", label: "Position", required: true }, { name: "department", label: "Department", placeholder: "Not set" },
    { name: "branch", label: "Branch", required: true }, { name: "employmentType", label: "Employment type", required: true },
    { name: "startDate", label: "Start date", kind: "date", required: true }, { name: "probationEndDate", label: "Probation ends", kind: "date" },
    { name: "reportsTo", label: "Reports to", required: true },
    { name: "schedule", label: "Work schedule", required: true, help: "Shown on the profile and carried from the offer." },
    { name: "shiftStart", label: "Shift start", kind: "time", help: "Used by Performance to score Punctuality." },
    { name: "shiftEnd", label: "Shift end", kind: "time", help: "Used by Performance to score Full shift." },
    { name: "workingDays", label: "Working days", kind: "days", help: "Scheduled days in a period are counted from these." },
    // Onboarding is left only by activation, so the status can be set only once the person has started.
    { name: "status", label: "Status", kind: "select", required: true, options: () => EDITABLE_EMPLOYEE_STATUSES, hidden: initial => !initial.status || initial.status === "Onboarding" },
  ] },
  emergencyContact: { title: "Emergency contact", fields: [
    { name: "name", label: "Name" }, { name: "relationship", label: "Relationship", kind: "select", options: () => RELATIONSHIPS, placeholder: "Choose a relationship" },
    { name: "mobile", label: "Mobile" },
  ] },
  governmentIds: { title: "Government IDs", fields: [
    { name: "sss", label: "SSS number" }, { name: "philhealth", label: "PhilHealth number" },
    { name: "pagibigMid", label: "Pag-IBIG MID" }, { name: "tin", label: "TIN" },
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
    if (!value) { if (field.required) errors[field.name] = `${field.label.replace(" (₱)", "")} is required.`; continue; }
    if (value.length > (section === "governmentIds" ? 100 : 1000)) errors[field.name] = "Too long.";
    if (field.kind === "date" && !validDate(value)) errors[field.name] = "Enter a valid date.";
    else if (field.name === "birthday" && value > today) errors[field.name] = "Birthday can't be in the future.";
    if (field.name === "mobile" && !/^(09|\+639)\d{9}$/.test(value)) errors[field.name] = "Use 09XXXXXXXXX or +639XXXXXXXXX.";
    if (field.name === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) errors[field.name] = "Enter a valid email address.";
    if (field.kind === "number" && !(/^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 2147483647)) errors[field.name] = "Enter a whole peso amount of at least 1.";
    if (field.kind === "time" && !isClockTime(value)) errors[field.name] = "Enter a valid time.";
    if (field.kind === "days" && !parseWorkingDays(value)) errors[field.name] = "Choose at least one working day.";
    if (field.name === "addressZip" && !/^\d{4}$/.test(value)) errors[field.name] = "Use the 4-digit ZIP code.";
    if (field.kind === "select" && field.name !== "relationship" && !selectOptions(field, values, initial).includes(value)) errors[field.name] = `Choose a ${field.label.toLowerCase()}.`;
    if (field.name === "relationship" && !(RELATIONSHIPS as readonly string[]).includes(value) && value !== initial.relationship) errors[field.name] = "Choose a relationship.";
  }
  if (section === "personal") {
    const province = (values.addressProvince ?? "").trim(), city = (values.addressCity ?? "").trim();
    if (province && !city) errors.addressCity = "Choose a city or municipality.";
    if (city && !province) errors.addressProvince = "Choose a province.";
  }
  if (section === "employment") Object.assign(errors, shiftErrors(values, errors));
  const effective = (values.effectiveDate ?? "").trim();
  if (SECTION_FORMS[section].effectiveDate && effective && !validDate(effective)) errors.effectiveDate = "Enter a valid date.";
  return errors;
}

/**
 * The shift is all or nothing: once any of the three is filled, the other two are needed, and the end must be after
 * the start. An Employee with no shift is allowed (they are simply not scored), so an empty shift is not an error.
 * Only the problems not already found are returned.
 */
function shiftErrors(values: FormValues, found: FormErrors): FormErrors {
  const [start, end, days] = SHIFT_FIELDS.map((name) => (values[name] ?? "").trim());
  const errors: FormErrors = {};
  if (!start && !end && !days) return errors;
  if (!start && !found.shiftStart) errors.shiftStart = "Enter a shift start.";
  if (!end && !found.shiftEnd) errors.shiftEnd = "Enter a shift end.";
  if (!days && !found.workingDays) errors.workingDays = "Choose at least one working day.";
  if (isClockTime(start) && isClockTime(end) && !isAfter(end, start)) errors.shiftEnd = SHIFT_ORDER_MESSAGE;
  return errors;
}

/**
 * Only fields the user changed are sent, so history and audit record real changes. Empty optional fields become null.
 * The address goes as a whole when any part of it changed, so the server can check the city against the province.
 */
export function sectionPayload(section: EditSection, values: FormValues, initial: FormValues): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  const shift = (SHIFT_FIELDS as readonly string[]);
  const changed = (name: string) => (values[name] ?? "").trim() !== (initial[name] ?? "").trim();
  const addressChanged = section === "personal" && ADDRESS_FIELDS.some(changed);
  for (const field of visibleFields(section, initial)) {
    if (section === "employment" && shift.includes(field.name)) continue;
    const value = (values[field.name] ?? "").trim();
    if (section !== "governmentIds" && !changed(field.name) && !(addressChanged && ADDRESS_FIELDS.includes(field.name))) continue;
    payload[field.name] = field.kind === "number" ? Number(value) : value || null;
  }
  // The shift travels whole: if any part changed, all three are sent, and three empty values clear it.
  if (section === "employment" && SHIFT_FIELDS.some((name) => (values[name] ?? "").trim() !== (initial[name] ?? "").trim())) {
    payload.shiftStart = (values.shiftStart ?? "").trim() || null;
    payload.shiftEnd = (values.shiftEnd ?? "").trim() || null;
    payload.workingDays = parseWorkingDays(values.workingDays ?? "");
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
      return pick({ ...employee.personal, addressStreet: structured ? address.street : homeAddress, addressBarangay: address.barangay,
        addressCity: address.city, addressProvince: address.province, addressZip: address.zip });
    }
    case "employment": return pick({ ...employee.employment, employmentType: employee.contract.contractType });
    case "emergencyContact": return pick(typeof employee.emergencyContact === "string" ? {} : employee.emergencyContact);
    case "contract": return pick("monthlyPay" in employee.contract ? { monthlyPay: employee.contract.monthlyPay } : {});
    case "governmentIds": return pick({});
  }
}

export const idsToValues = (ids: Partial<GovernmentIds>): FormValues => Object.fromEntries(Object.entries(ids).map(([k, v]) => [k, v ?? ""]));
