// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EmployeeProfile } from "@/components/employees/employee-profile";
import { PRE_EMPLOYMENT_DOCUMENTS } from "@/lib/offer-documents";
import type { EmployeeDetail } from "@/lib/employees";

vi.mock("@/app/(hrms)/employee-information/[id]/actions", () => ({ saveSection: vi.fn(), revealGovernmentIds: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
afterEach(cleanup);

const documents = PRE_EMPLOYMENT_DOCUMENTS.map((d) => ({ ...d, fileName: null, uploadedAt: null, validUntil: null, viewUrl: null, status: "Not provided yet" }));
const employee = {
  id: 9, employeeNumber: "BR-EMP-0009",
  personal: { name: "E2E Recovery Verify", email: "e2e@example.test", birthday: null, age: null, sex: null, civilStatus: null, mobile: null, homeAddress: null, address: { street: null, barangay: null, city: null, province: null, zip: null } },
  employment: { position: "Cashier", department: null, branch: "Cainta branch", startDate: "2026-12-13", status: "Onboarding", probationEndDate: null, reportsTo: "HRMS Manager", schedule: "Mon-Fri",
    hiredFrom: { offerId: 11, applicationId: 18, offerUrl: "/offers/11", applicationUrl: "/applicants/18" } },
  governmentIds: "Not provided yet", emergencyContact: "Not provided yet", documents,
  contract: { offerLetterSigned: true, contractType: "Full-time" },
  canEdit: { personal: true, employment: true, emergencyContact: true, governmentIds: false, contract: false, documents: true },
  documentHistory: [],
} as unknown as EmployeeDetail;
const show = () => render(<EmployeeProfile employee={employee} history={[]} activity={[]} training={<p>Training history panel</p>} />);
const has = (el: Element, ...names: string[]) => names.forEach((name) => expect(el.classList.contains(name), `${name} on <${el.tagName.toLowerCase()}>`).toBe(true));

it("stacks the header below the sm breakpoint and is the single row it always was from sm up", () => {
  show();
  const header = screen.getByRole("heading", { level: 1 }).parentElement!.parentElement!.parentElement!;
  has(header, "grid", "grid-cols-[auto_1fr]", "sm:flex", "sm:flex-wrap");
  // the name and the badge stack on a phone, sit side by side from sm up
  has(screen.getByRole("heading", { level: 1 }).parentElement!, "flex-col", "sm:flex-row");
  // the subtitle takes the full width on its own line on a phone
  has(screen.getByText("BR-EMP-0009 · Cashier · Cainta branch · starts 13 Dec 2026"), "col-span-2", "sm:col-auto");
});

it("makes View onboarding and Edit details full width on a phone only", () => {
  show();
  has(screen.getByRole("link", { name: /View onboarding/ }), "col-span-2", "w-full", "sm:w-auto", "sm:col-auto");
  has(screen.getByRole("button", { name: /Edit details/ }), "col-span-2", "w-full", "sm:w-auto", "sm:col-auto");
});

it("shows the name once, as the page heading, with the status badge beside it", () => {
  show();
  expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("E2E Recovery Verify");
  expect(screen.getByText("Onboarding")).toBeTruthy();
});

it("keeps the underline tabs on one row that scrolls sideways when it runs out of room, without shrinking any tab", () => {
  show();
  const list = screen.getByRole("tablist", { name: "Employee record" });
  has(list, "w-full", "flex-nowrap", "overflow-x-auto");
  const tabs = screen.getAllByRole("tab");
  expect(tabs.map((t) => t.textContent)).toEqual(["Details", "Documents 0", "Employment history", "Activity", "Training history"]);
  tabs.forEach((tab) => has(tab, "shrink-0"));
});

it("still switches tabs", async () => {
  show();
  expect(screen.getByRole("tab", { name: "Details" }).getAttribute("aria-selected")).toBe("true");
  await userEvent.click(screen.getByRole("tab", { name: "Training history" }));
  expect(screen.getByRole("tab", { name: "Training history" }).getAttribute("aria-selected")).toBe("true");
  expect(screen.getByText("Training history panel")).toBeTruthy();
});
