// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EmployeeProfile } from "@/components/employees/employee-profile";
import { PRE_EMPLOYMENT_DOCUMENTS } from "@/lib/offer-documents";
import { formatEmployeeDate } from "@/lib/employee-view";
import type { EmployeeDetail } from "@/lib/employees";

vi.mock("@/app/(hrms)/employee-information/[id]/actions", () => ({ saveSection: vi.fn(), revealGovernmentIds: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
beforeEach(() => { vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const documents = PRE_EMPLOYMENT_DOCUMENTS.map((d) => ({ ...d, fileName: null, uploadedAt: null, validUntil: null, viewUrl: null, status: "Not provided yet" }));

/** The Employment section of an Employee, as `employees.read` returns it: `schedule` is the stored text, `workSchedule` is what the card shows. */
function detail(employment: Partial<EmployeeDetail["employment"]> = {}): EmployeeDetail {
  return {
    id: 58, employeeNumber: "BR-EMP-0058",
    personal: { name: "Ellaine Mae D. Torres", email: "ellaine@example.com", birthday: null, age: null, sex: null, civilStatus: null, mobile: null, homeAddress: null, address: { street: null, barangay: null, city: null, province: null, zip: null } },
    employment: { position: "Branch Cashier", department: "Branches", branch: "Cainta branch", startDate: "2026-11-10", status: "Onboarding", probationEndDate: null, reportsTo: "Paolo Garcia",
      schedule: "Mon-Sat, 6 AM-2 PM", workSchedule: "Mon–Sat · 6:00 AM – 2:00 PM", shiftStart: "06:00", shiftEnd: "14:00", workingDays: [1, 2, 3, 4, 5, 6],
      hiredFrom: { offerId: 9, applicationId: 398, offerUrl: "/offers/9", applicationUrl: "/applicants/398" }, ...employment },
    governmentIds: "Not provided yet", emergencyContact: "Not provided yet", documents,
    contract: { offerLetterSigned: true, contractType: "Full-time · Probationary" },
    canEdit: { personal: true, employment: true, emergencyContact: true, governmentIds: false, contract: false, documents: true },
    documentHistory: [],
  } as unknown as EmployeeDetail;
}
const card = (employee: EmployeeDetail) => {
  render(<EmployeeProfile employee={employee} history={[]} activity={[]} />);
  return screen.getByLabelText("Employment");
};
const value = (region: HTMLElement, label: string) => within(region).getByText(label).nextElementSibling?.textContent;

it("shows Work schedule as the days and the shift hours when the shift is set", () => {
  const employment = card(detail());
  expect(value(employment, "Work schedule")).toBe("Mon–Sat · 6:00 AM – 2:00 PM");
  expect(within(employment).queryByText("Mon-Sat, 6 AM-2 PM")).toBeNull();
});

it("shows the stored schedule text as Work schedule when no shift is set", () => {
  const employment = card(detail({ schedule: "Mon-Fri", workSchedule: "Mon-Fri", shiftStart: null, shiftEnd: null, workingDays: null }));
  expect(value(employment, "Work schedule")).toBe("Mon-Fri");
});

it("shows Probation ends from the saved date, and the edit form starts from that same date", async () => {
  const employee = detail({ probationEndDate: "2027-06-13" });
  const employment = card(employee);
  expect(value(employment, "Probation ends")).toBe(formatEmployeeDate("2027-06-13"));
  await userEvent.click(within(employment).getByRole("button", { name: "Edit Employment" }));
  expect(within(screen.getByRole("dialog")).getByLabelText(/Probation ends/)).toHaveProperty("value", "2027-06-13");
});

it("says Not provided yet for Probation ends only when there is no date", async () => {
  const employment = card(detail({ probationEndDate: null }));
  expect(value(employment, "Probation ends")).toBe("Not provided yet");
  await userEvent.click(within(employment).getByRole("button", { name: "Edit Employment" }));
  expect(within(screen.getByRole("dialog")).getByLabelText(/Probation ends/)).toHaveProperty("value", "");
});

it("lists the fields in the Figma order", () => {
  const employment = card(detail());
  const labels = [...employment.querySelectorAll("dt")].map((dt) => dt.textContent);
  expect(labels).toEqual(["Position", "Department", "Branch", "Employment type", "Start date", "Probation ends", "Reports to", "Work schedule", "Biometric ID", "Hired from"]);
});

it("is one column of label-and-value fields on a phone, three from sm up, with Edit in the card header", () => {
  const employment = card(detail());
  const fields = employment.querySelector("dl") as HTMLElement;
  expect(fields.classList.contains("grid")).toBe(true);
  expect(fields.classList.contains("sm:grid-cols-3")).toBe(true);
  expect([...fields.classList].some((name) => /^grid-cols-/.test(name))).toBe(false);
  // each field is a label above its value
  const first = fields.firstElementChild as HTMLElement;
  expect(first.classList.contains("flex-col")).toBe(true);
  expect(first.children[0].tagName).toBe("DT");
  expect(first.children[1].tagName).toBe("DD");
  // the Edit button sits beside the card title, above the fields
  const edit = within(employment).getByRole("button", { name: "Edit Employment" });
  const title = within(employment).getByText("Employment", { selector: "h2, h3, div, p, span" });
  expect(title.parentElement?.contains(edit)).toBe(true);
  expect(fields.contains(edit)).toBe(false);
});
