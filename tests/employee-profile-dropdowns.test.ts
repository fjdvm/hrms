import { expect, it } from "vitest";
import { barangaysOf, isBarangay } from "@/lib/barangays";
import { employeeChoicesFor } from "@/lib/employee-choices";
import { SECTION_FORMS, initialValues, sectionPayload, selectOptions, validateSection, type EditSection } from "@/lib/employee-edit-form";
import { composeName, splitName } from "@/lib/employee-name";
import { dropdownProblem, fullNameProblem } from "@/lib/employee-section-rules";
import { parseScheduleSummary, scheduleFromForm } from "@/lib/posting-schedule";
import { scheduleSummary } from "@/lib/work-schedule";
import type { EmployeeDetail } from "@/lib/employees";

it("splits a stored name into first, middle and last, and puts it back together", () => {
  expect(splitName("Juan Dela Cruz")).toEqual({ firstName: "Juan", middleName: "Dela", lastName: "Cruz" });
  expect(splitName("  Ana   Reyes ")).toEqual({ firstName: "Ana", middleName: "", lastName: "Reyes" });
  expect(splitName("Cher")).toEqual({ firstName: "Cher", middleName: "", lastName: "" });
  expect(composeName({ firstName: "Juan", middleName: "", lastName: "Cruz" })).toBe("Juan Cruz");
  expect(composeName({ firstName: " Maria ", middleName: "Dela  Rosa", lastName: "Santos" })).toBe("Maria Dela Rosa Santos");
});

it("shows the name as three fields, checks each part, and saves the whole name only when a part changed", () => {
  const detail = { personal: { name: "Juan Dela Cruz", email: "j@x.test", sex: "Male", civilStatus: "Single", address: {}, homeAddress: null } } as unknown as EmployeeDetail;
  const initial = initialValues("personal", detail);
  expect(initial).toMatchObject({ firstName: "Juan", middleName: "Dela", lastName: "Cruz" });
  expect(validateSection("personal", { ...initial, firstName: "J0hn" }, "2026-12-09", initial)).toHaveProperty("firstName");
  expect(validateSection("personal", { ...initial, lastName: "" }, "2026-12-09", initial)).toEqual({ lastName: "Last name is required." });
  expect(sectionPayload("personal", { ...initial, email: "k@x.test" }, initial)).toEqual({ email: "k@x.test" });
  expect(sectionPayload("personal", { ...initial, lastName: "Reyes" }, initial)).toEqual({ name: "Juan Dela Reyes" });
  // A name saved as one word has no last name yet; it can still be edited without one until HR adds it.
  const one = initialValues("personal", { personal: { ...detail.personal, name: "Cher" } } as unknown as EmployeeDetail);
  expect(validateSection("personal", { ...one, email: "c@x.test" }, "2026-12-09", one)).toEqual({});
});

it("offers fixed lists for Employment type, Sex and Civil status, keeping a value saved before the lists", () => {
  const field = (section: EditSection, name: string) => SECTION_FORMS[section].fields.find((f) => f.name === name)!;
  expect(selectOptions(field("employment", "employmentType"), {}, {})).toEqual(["Full-time", "Part-time", "Contractual"]);
  expect(selectOptions(field("personal", "sex"), {}, {})).toEqual(["Male", "Female"]);
  expect(selectOptions(field("personal", "civilStatus"), {}, {})).toEqual(["Single", "Married", "Widowed", "Separated", "Divorced"]);
  expect(selectOptions(field("employment", "employmentType"), { employmentType: "Regular" }, { employmentType: "Regular" })[0]).toBe("Regular");
  expect(validateSection("employment", { position: "A", branch: "B", employmentType: "Freelance", startDate: "2026-01-01", reportsTo: "Ana" }, "2026-12-09", {}).employmentType).toBeTruthy();
});

it("has the barangays of a city, and a barangay belongs to one city only", () => {
  expect(barangaysOf("Rizal", "Cainta").length).toBeGreaterThan(5);
  expect(barangaysOf("Rizal", "Nowhere")).toEqual([]);
  const [first] = barangaysOf("Rizal", "Cainta");
  expect(isBarangay("Rizal", "Cainta", first)).toBe(true);
  expect(isBarangay("Rizal", "Taytay", "Not a barangay")).toBe(false);
});

const dbWith = (stored: Record<string, string | null>) => ({ query: async () => ({ rows: [stored] }) }) as never;
const STORED = { employment_type: "Regular", sex: null, civil_status: "Married", address_barangay: null, address_province: "Rizal", address_city: "Cainta" };

it("refuses a dropdown value outside its list on the server, unless it is the one already saved", async () => {
  expect(await dropdownProblem(dbWith(STORED), 1, "employment", { employmentType: "Freelance" })).toBe(true);
  expect(await dropdownProblem(dbWith(STORED), 1, "employment", { employmentType: "Part-time" })).toBe(false);
  expect(await dropdownProblem(dbWith(STORED), 1, "employment", { employmentType: "Regular" })).toBe(false);
  expect(await dropdownProblem(dbWith(STORED), 1, "personal", { sex: "Other" })).toBe(true);
  expect(await dropdownProblem(dbWith(STORED), 1, "personal", { civilStatus: "Widowed" })).toBe(false);
  expect(await dropdownProblem(dbWith(STORED), 1, "personal", { addressBarangay: "Not a barangay" })).toBe(true);
  expect(await dropdownProblem(dbWith(STORED), 1, "personal", { addressBarangay: barangaysOf("Rizal", "Cainta")[0] })).toBe(false);
  expect(await dropdownProblem(dbWith(STORED), 1, "personal", { addressBarangay: barangaysOf("Rizal", "Taytay")[0], addressProvince: "Rizal", addressCity: "Taytay" })).toBe(false);
  expect(await dropdownProblem(dbWith(STORED), 1, "personal", { addressBarangay: barangaysOf("Rizal", "Taytay")[0] })).toBe(true);
  expect(await dropdownProblem(dbWith(STORED), 1, "personal", { addressBarangay: null })).toBe(false);
});

it("refuses a name with characters that do not belong", () => {
  expect(fullNameProblem("Juan Dela Cruz")).toBe(false);
  expect(fullNameProblem("Mary-Ann O'Neil Jr.")).toBe(false);
  expect(fullNameProblem("J0hn Cruz")).toBe(true);
  expect(fullNameProblem("<b>Juan</b>")).toBe(true);
});

it("lists Staff and barangays only for a Staff member who holds Employee Information", async () => {
  const names = async () => ["Ana", "Ben"];
  const allowed = employeeChoicesFor(undefined, names);
  // No session: the Portal refuses, so nothing is listed.
  expect(await allowed.staff()).toBeNull();
  expect(await allowed.barangays("Rizal", "Cainta")).toEqual([]);
});

it("reads a posting's work schedule back from its saved summary, and leaves older free text alone", () => {
  const schedule = { days: [1, 2, 3, 4, 5], start: "09:00", end: "18:00" };
  expect(parseScheduleSummary(scheduleSummary(schedule))).toEqual(schedule);
  expect(parseScheduleSummary(scheduleSummary({ days: [1, 3, 4, 6], start: "06:30", end: "14:00" }))).toEqual({ days: [1, 3, 4, 6], start: "06:30", end: "14:00" });
  expect(parseScheduleSummary("Mon–Fri, 9am–6pm")).toBeNull();
  expect(parseScheduleSummary(null)).toBeNull();
});

it("saves the picker as its summary, keeps older text while the picker is empty, and refuses a half-filled picker", () => {
  const form = (entries: Record<string, string>) => Object.entries(entries).reduce((data, [k, v]) => (data.set(k, v), data), new FormData());
  expect(scheduleFromForm(form({ workDays: "1,2,3,4,5", shiftStart: "09:00", shiftEnd: "18:00" }))).toEqual({ text: "Mon–Fri · 9:00 AM – 6:00 PM", invalid: false });
  expect(scheduleFromForm(form({ workDays: "", shiftStart: "", shiftEnd: "", workSchedule: "Weekends" }))).toEqual({ text: "Weekends", invalid: false });
  expect(scheduleFromForm(form({}))).toEqual({ text: null, invalid: false });
  expect(scheduleFromForm(form({ workDays: "1,2", shiftStart: "09:00", shiftEnd: "" })).invalid).toBe(true);
  expect(scheduleFromForm(form({ workDays: "1,2", shiftStart: "18:00", shiftEnd: "09:00" })).invalid).toBe(true);
  expect(scheduleFromForm(form({ workDays: "1,2", shiftStart: "09:00", shiftEnd: "18:00", workSchedule: "Weekends" })).text).toBe("Mon, Tue · 9:00 AM – 6:00 PM");
});
