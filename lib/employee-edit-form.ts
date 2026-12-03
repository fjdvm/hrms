import type { EmployeeDetail, EmployeeSection, GovernmentIds } from "./employees";
import { isAfter, isClockTime } from "./validators/time";
import { parseWorkingDays } from "./validators/weekdays";
import { scheduleSummary } from "./work-schedule";

export type FieldSpec = { name: string; label: string; kind?: "text" | "date" | "number" | "textarea"; required?: boolean; help?: string; placeholder?: string };
export type EditSection = EmployeeSection | "governmentIds";
export type FormValues = Record<string, string>;
export type FormErrors = Record<string, string>;

/** The one fixed shift: the same hours on every Working day. All three are set together or all are empty. */
export const SHIFT_FIELDS = ["shiftStart", "shiftEnd", "workingDays"] as const;
/**
 * The Work schedule picker holds these in the form beside the fields: the three shift values, and the stored schedule text they summarise.
 * They are not listed in `fields`, so the dialog draws the picker for them instead of three inputs.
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

export const SECTION_FORMS: Record<EditSection, { title: string; fields: FieldSpec[]; effectiveDate?: boolean; notice?: string; noticeWhen?: (values: FormValues) => boolean; footnote?: string }> = {
  personal: { title: "Personal information", fields: [
    { name: "name", label: "Full name", required: true }, { name: "birthday", label: "Birthday", kind: "date" },
    { name: "sex", label: "Sex" }, { name: "civilStatus", label: "Civil status" }, { name: "mobile", label: "Mobile" },
    { name: "email", label: "Email", required: true }, { name: "homeAddress", label: "Home address", kind: "textarea" },
  ] },
  employment: { title: "Employment", effectiveDate: true, notice: NO_SHIFT_NOTICE, noticeWhen: hasNoShift, footnote: "Saved to the employee history.", fields: [
    { name: "position", label: "Position", required: true }, { name: "department", label: "Department", placeholder: "Not set" },
    { name: "branch", label: "Branch", required: true }, { name: "employmentType", label: "Employment type", required: true },
    { name: "startDate", label: "Start date", kind: "date", required: true }, { name: "probationEndDate", label: "Probation ends", kind: "date" },
    { name: "reportsTo", label: "Reports to", required: true },
  ] },
  emergencyContact: { title: "Emergency contact", fields: [
    { name: "name", label: "Name" }, { name: "relationship", label: "Relationship" }, { name: "mobile", label: "Mobile" },
  ] },
  governmentIds: { title: "Government IDs", fields: [
    { name: "sss", label: "SSS number" }, { name: "philhealth", label: "PhilHealth number" },
    { name: "pagibigMid", label: "Pag-IBIG MID" }, { name: "tin", label: "TIN" },
  ] },
  contract: { title: "Contract", effectiveDate: true, fields: [{ name: "monthlyPay", label: "Monthly pay (₱)", kind: "number", required: true }] },
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (v: string) => DATE.test(v) && new Date(v).toISOString().slice(0, 10) === v;

/** Mirrors the server's rules so errors appear inline before a request is sent; the server still has the final say. */
export function validateSection(section: EditSection, values: FormValues, today: string): FormErrors {
  const errors: FormErrors = {};
  for (const field of SECTION_FORMS[section].fields) {
    const value = (values[field.name] ?? "").trim();
    if (!value) { if (field.required) errors[field.name] = `${field.label.replace(" (₱)", "")} is required.`; continue; }
    if (value.length > (section === "governmentIds" ? 100 : 1000)) errors[field.name] = "Too long.";
    if (field.kind === "date" && !validDate(value)) errors[field.name] = "Enter a valid date.";
    else if (field.name === "birthday" && value > today) errors[field.name] = "Birthday can't be in the future.";
    if (field.name === "mobile" && !/^(09|\+639)\d{9}$/.test(value)) errors[field.name] = "Use 09XXXXXXXXX or +639XXXXXXXXX.";
    if (field.name === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) errors[field.name] = "Enter a valid email address.";
    if (field.kind === "number" && !(/^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 2147483647)) errors[field.name] = "Enter a whole peso amount of at least 1.";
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

/** Only fields the user changed are sent, so history and audit record real changes. Empty optional fields become null. */
export function sectionPayload(section: EditSection, values: FormValues, initial: FormValues): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  for (const field of SECTION_FORMS[section].fields) {
    const value = (values[field.name] ?? "").trim();
    if (section !== "governmentIds" && value === (initial[field.name] ?? "").trim()) continue;
    payload[field.name] = field.kind === "number" ? Number(value) : value || null;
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
    case "personal": return pick(employee.personal);
    case "employment": {
      const { employment } = employee;
      const shift = { shiftStart: employment.shiftStart, shiftEnd: employment.shiftEnd, workingDays: employment.workingDays?.join(",") };
      return { ...pick({ ...employment, employmentType: employee.contract.contractType }), ...Object.fromEntries(Object.entries(shift).map(([k, v]) => [k, v ?? ""])) };
    }
    case "emergencyContact": return pick(typeof employee.emergencyContact === "string" ? {} : employee.emergencyContact);
    case "contract": return pick("monthlyPay" in employee.contract ? { monthlyPay: employee.contract.monthlyPay } : {});
    case "governmentIds": return pick({});
  }
}

export const idsToValues = (ids: Partial<GovernmentIds>): FormValues => Object.fromEntries(Object.entries(ids).map(([k, v]) => [k, v ?? ""]));
