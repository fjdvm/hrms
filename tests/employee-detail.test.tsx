// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EmployeeProfile } from "@/components/employees/employee-profile";
import { PRE_EMPLOYMENT_DOCUMENTS } from "@/lib/offer-documents";
import { formatEmployeeDate, headerSubtitle, ONBOARDING_ROW_URL } from "@/lib/employee-view";
import type { EmployeeDetail } from "@/lib/employees";

const actions = vi.hoisted(() => ({ saveSection: vi.fn(), revealGovernmentIds: vi.fn() }));
vi.mock("@/app/(hrms)/employee-information/[id]/actions", () => actions);
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const documents = PRE_EMPLOYMENT_DOCUMENTS.map((d, i) => i === 2
  ? { ...d, fileName: null, uploadedAt: null, validUntil: null, viewUrl: null, status: "Not provided yet" }
  : { ...d, fileName: `${d.type}.pdf`, uploadedAt: "2026-10-12 08:00:00+00", validUntil: d.type === "health" ? "2027-10-29" : null, viewUrl: `/api/employees/58/documents/${d.type}`, status: "Submitted" });

function employee(over: Partial<EmployeeDetail> = {}): EmployeeDetail {
  return {
    id: 58, employeeNumber: "BR-EMP-0058",
    personal: { name: "Ellaine Mae D. Torres", email: "ellaine@example.com", birthday: "1999-03-14", age: 27, sex: "Female", civilStatus: "Single", mobile: "0917 220 6612", homeAddress: "Cainta, Rizal",
      address: { street: null, barangay: null, city: null, province: null, zip: null } },
    employment: { position: "Branch Cashier", department: "Branches", branch: "Cainta branch", startDate: "2026-11-10", status: "Onboarding", probationEndDate: null, reportsTo: "Paolo Garcia", schedule: "Mon–Sat", workSchedule: "Mon–Sat",
      hiredFrom: { offerId: 9, applicationId: 398, offerUrl: "/offers/9", applicationUrl: "/applicants/398" } },
    governmentIds: { sss: "34-•••••••-8", philhealth: null, pagibigMid: null, tin: null },
    emergencyContact: "Not provided yet",
    documents,
    contract: { offerLetterSigned: true, contractType: "Full-time · Probationary" },
    canEdit: { personal: true, employment: true, emergencyContact: true, governmentIds: false, contract: false, documents: true },
    documentHistory: [],
    ...over,
  } as EmployeeDetail;
}

it("shows the header, back link and onboarding link", () => {
  render(<EmployeeProfile employee={employee()} history={[]} activity={[]} />);
  expect(screen.getByRole("heading", { name: "Ellaine Mae D. Torres" })).toBeTruthy();
  expect(screen.getByText("Onboarding", { selector: "div" })).toBeTruthy();
  expect(screen.getByText("BR-EMP-0058 · Branch Cashier · Cainta branch · starts 10 Nov 2026")).toBeTruthy();
  expect(screen.getByRole("link", { name: /Employee information/ }).getAttribute("href")).toBe("/employee-information");
  expect(screen.getByRole("link", { name: /View onboarding/ }).getAttribute("href")).toBe(ONBOARDING_ROW_URL(58));
  expect(screen.getByRole("button", { name: /Edit details/ })).toBeTruthy();
});

it("lists the four tabs with the submitted document count", () => {
  render(<EmployeeProfile employee={employee()} history={[]} activity={[]} />);
  expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Details", "Documents 6", "Employment history", "Activity"]);
});

it("Details tab: IDs as given, empty sections say so, gaps are spelled out", () => {
  render(<EmployeeProfile employee={employee()} history={[]} activity={[]} />);
  expect(screen.getByText("Visible to HR only")).toBeTruthy();
  expect(screen.getByText("34-•••••••-8")).toBeTruthy();
  expect(within(screen.getByLabelText("Emergency contact")).getByText("Not provided yet")).toBeTruthy();
  expect(screen.getByText("14 Mar 1999 · 27 years old")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Application #398" }).getAttribute("href")).toBe("/applicants/398");
  expect(screen.getByText("6 of 7")).toBeTruthy();
});

it("hides monthly pay unless the server sent it", () => {
  const { unmount } = render(<EmployeeProfile employee={employee()} history={[]} activity={[]} />);
  expect(screen.queryByText("Monthly pay")).toBeNull();
  unmount();
  render(<EmployeeProfile employee={employee({ contract: { offerLetterSigned: true, contractType: "Regular", monthlyPay: 15500 } as EmployeeDetail["contract"] })} history={[]} activity={[]} />);
  expect(screen.getByText("₱15,500")).toBeTruthy();
});

it("Documents tab lists all 7 with a view action only where a file exists", async () => {
  render(<EmployeeProfile employee={employee()} history={[]} activity={[]} />);
  await userEvent.click(screen.getByRole("tab", { name: /Documents/ }));
  const panel = screen.getByRole("tabpanel");
  expect(within(panel).getAllByRole("listitem")).toHaveLength(7);
  expect(within(panel).getAllByRole("button", { name: /^View/ })).toHaveLength(6);
  expect(within(panel).getByText("Missing")).toBeTruthy();
  expect(within(panel).getByText("Valid until 29 Oct 2027")).toBeTruthy();
});

it("views a document inside HRMS: a PDF in a frame, an image as an image, both through the HRMS link", async () => {
  const withImage = documents.map(d => d.type === "valid-id" ? { ...d, fileName: "id-front.JPG" } : d);
  render(<EmployeeProfile employee={employee({ documents: withImage })} history={[]} activity={[]} />);
  await userEvent.click(screen.getByRole("tab", { name: /Documents/ }));
  await userEvent.click(within(screen.getByRole("tabpanel")).getByRole("button", { name: "View Resume" }));
  let dialog = screen.getByRole("dialog", { name: "Resume" });
  expect(within(dialog).getByTitle("Resume").getAttribute("src")).toBe("/api/employees/58/documents/resume");
  expect(within(dialog).getByRole("link", { name: /Open in new tab/ }).getAttribute("href")).toBe("/api/employees/58/documents/resume");
  await userEvent.click(within(dialog).getByRole("button", { name: "Close" }));
  const label = PRE_EMPLOYMENT_DOCUMENTS.find(d => d.type === "valid-id")!.label;
  await userEvent.click(within(screen.getByRole("tabpanel")).getByRole("button", { name: `View ${label}` }));
  dialog = screen.getByRole("dialog", { name: label });
  expect(within(dialog).getByRole("img", { name: label }).getAttribute("src")).toBe("/api/employees/58/documents/valid-id");
});

it("says No file for a document recorded as submitted without a stored file", async () => {
  render(<EmployeeProfile employee={employee({ documents: documents.map(d => d.type === "resume" ? { ...d, viewUrl: null } : d) })} history={[]} activity={[]} />);
  await userEvent.click(screen.getByRole("tab", { name: /Documents/ }));
  const panel = screen.getByRole("tabpanel");
  expect(within(panel).getAllByRole("button", { name: /^View/ })).toHaveLength(5);
  expect(within(panel).getByText("No file")).toBeTruthy();
});

it("Documents tab filters and sorts in the browser", async () => {
  const user = userEvent.setup();
  const dated = documents.map(d => d.type === "health" ? { ...d, uploadedAt: "2026-11-01 08:00:00+00" } : d);
  render(<EmployeeProfile employee={employee({ documents: dated })} history={[]} activity={[]} />);
  await user.click(screen.getByRole("tab", { name: /Documents/ }));
  const panel = () => screen.getByRole("tabpanel");
  const shown = () => within(panel()).queryAllByRole("listitem").map(li => li.querySelector("span")?.textContent);
  await user.click(within(panel()).getByRole("button", { name: "Filter documents" }));
  await user.click(await screen.findByRole("menuitem", { name: /^Missing/ }));
  expect(shown()).toEqual([PRE_EMPLOYMENT_DOCUMENTS[2].label]);
  await user.click(within(panel()).getByRole("button", { name: "Filter documents" }));
  await user.click(await screen.findByRole("menuitem", { name: /^Submitted/ }));
  await user.click(within(panel()).getByRole("button", { name: "Sort documents" }));
  await user.click(await screen.findByRole("menuitem", { name: /Upload date/ }));
  expect(shown()[0]).toBe(PRE_EMPLOYMENT_DOCUMENTS.find(d => d.type === "health")!.label);
  expect(shown()).toHaveLength(6);
});

const manager = () => employee({ canEdit: { personal: true, employment: true, emergencyContact: true, governmentIds: true, contract: true, documents: true },
  contract: { offerLetterSigned: true, contractType: "Regular", monthlyPay: 15500 } as EmployeeDetail["contract"] });

it("offers Edit only on the sections the user may edit", () => {
  const { unmount } = render(<EmployeeProfile employee={employee()} history={[]} activity={[]} />);
  expect(screen.getAllByRole("button", { name: /^Edit (personal|employment|emergency)/i })).toHaveLength(3);
  expect(screen.queryByRole("button", { name: "Edit Government IDs" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Edit Contract" })).toBeNull();
  unmount();
  render(<EmployeeProfile employee={manager()} history={[]} activity={[]} />);
  expect(screen.getByRole("button", { name: "Edit Government IDs" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Edit Contract" })).toBeTruthy();
});

it("shows inline errors without calling the server, then saves and closes", async () => {
  actions.saveSection.mockResolvedValue({ ok: true });
  render(<EmployeeProfile employee={employee()} history={[]} activity={[]} />);
  await userEvent.click(screen.getByRole("button", { name: "Edit Personal information" }));
  const dialog = screen.getByRole("dialog");
  const mobile = within(dialog).getByLabelText("Mobile");
  await userEvent.clear(mobile);
  await userEvent.type(mobile, "123");
  await userEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));
  expect(within(dialog).getByRole("alert").textContent).toContain("09XXXXXXXXX");
  expect(actions.saveSection).not.toHaveBeenCalled();
  await userEvent.clear(mobile);
  await userEvent.type(mobile, "09171234567");
  await userEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));
  expect(actions.saveSection).toHaveBeenCalledWith(58, "personal", { mobile: "09171234567" }, undefined);
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("keeps the dialog open with the server's complaint when a save is refused", async () => {
  actions.saveSection.mockResolvedValue({ ok: false, error: "Check the highlighted fields and try again." });
  render(<EmployeeProfile employee={employee()} history={[]} activity={[]} />);
  await userEvent.click(screen.getByRole("button", { name: "Edit Emergency contact" }));
  await userEvent.type(screen.getByLabelText(/^First name/), "Marites");
  await userEvent.type(screen.getByLabelText(/^Last name/), "Torres");
  await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
  expect((await screen.findByRole("alert")).textContent).toContain("try again");
});

it("asks the server for a government ID only when Reveal is clicked", async () => {
  actions.revealGovernmentIds.mockResolvedValue({ ok: true, values: { sss: "34-1234567-8" } });
  render(<EmployeeProfile employee={manager()} history={[]} activity={[]} />);
  expect(actions.revealGovernmentIds).not.toHaveBeenCalled();
  expect(screen.queryByText("34-1234567-8")).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Reveal SSS number" }));
  expect(await screen.findByText("34-1234567-8")).toBeTruthy();
  expect(actions.revealGovernmentIds).toHaveBeenCalledWith(58, ["sss"]);
});

it("gives roles without permission no reveal button", () => {
  render(<EmployeeProfile employee={employee()} history={[]} activity={[]} />);
  expect(screen.queryByRole("button", { name: /Reveal/ })).toBeNull();
});

it("Employment history tab starts with Hired, then each change with old and new values", async () => {
  const history = [
    { id: "2", actorName: "Ada", kind: "Changed", field: "position", oldValue: "Cashier", newValue: "Supervisor", effectiveDate: "2027-01-01", occurredAt: "2026-11-13 01:00:00+00" },
    { id: "1", actorName: "Ada", kind: "Hired", field: "terms", oldValue: null, newValue: { position: "Cashier", branch: "Cainta" }, effectiveDate: "2026-11-10", occurredAt: "2026-11-01 01:00:00+00" },
  ];
  render(<EmployeeProfile employee={employee()} history={history} activity={[]} />);
  await userEvent.click(screen.getByRole("tab", { name: "Employment history" }));
  const items = within(screen.getByRole("tabpanel")).getAllByRole("listitem");
  expect(items[0].textContent).toContain("Hired");
  expect(items[0].textContent).toContain("Position: Cashier");
  expect(items[1].textContent).toContain("Cashier → Supervisor");
  expect(items[1].textContent).toContain("Effective 1 Jan 2027");
});

it("Activity tab lists who changed what, including System", async () => {
  const activity = [
    { id: "2", actorId: "system", actorName: "System", kind: "status", field: "status", oldValue: "Onboarding", newValue: "Probationary", occurredAt: "2026-11-13 01:00:00+00" },
    { id: "3", actorId: "ada", actorName: "Ada", kind: "reveal", field: "monthlyPay", oldValue: null, newValue: null, occurredAt: "2026-11-13 02:00:00+00" },
    { id: "1", actorId: "ada", actorName: "Ada", kind: "edit", field: "mobile", oldValue: null, newValue: "09171234567", occurredAt: "2026-11-12 01:00:00+00" },
  ];
  render(<EmployeeProfile employee={employee()} history={[]} activity={activity} />);
  await userEvent.click(screen.getByRole("tab", { name: "Activity" }));
  const items = within(screen.getByRole("tabpanel")).getAllByRole("listitem");
  expect(items[0].textContent).toContain("Status changed from Onboarding to Probationary");
  expect(items[0].textContent).toContain("System");
  expect(items[1].textContent).toContain("Mobile changed from — to 09171234567");
  expect(items).toHaveLength(2);
});

describe("Download all documents", () => {
  const save = vi.fn();
  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => "blob:zip");
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { save(this.download, this.href); });
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); save.mockClear(); });

  it("offers the button on the Details tab and, once opened, on the Documents tab", async () => {
    render(<EmployeeProfile employee={employee()} history={[]} activity={[]} />);
    expect(screen.getAllByRole("button", { name: "Download all documents" })).toHaveLength(1);
    await userEvent.click(screen.getByRole("tab", { name: /Documents/ }));
    expect(within(screen.getByRole("tabpanel")).getByRole("button", { name: "Download all documents" })).toBeTruthy();
  });

  it("downloads the ZIP from the employee's documents route", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("zip", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<EmployeeProfile employee={employee()} history={[]} activity={[]} />);
    await userEvent.click(screen.getByRole("button", { name: "Download all documents" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith("employee-58-digital-201.zip", "blob:zip"));
    expect(fetchMock.mock.calls[0][0]).toBe("/api/employees/58/documents");
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("is busy while the ZIP is preparing and blocks a second click", async () => {
    let finish!: (r: Response) => void;
    const fetchMock = vi.fn(() => new Promise<Response>((resolve) => { finish = resolve; }));
    vi.stubGlobal("fetch", fetchMock);
    render(<EmployeeProfile employee={employee()} history={[]} activity={[]} />);
    await userEvent.click(screen.getByRole("button", { name: "Download all documents" }));
    const busy = await screen.findByRole("button", { name: /Preparing/ });
    expect((busy as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(busy);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    finish(new Response("zip"));
    expect(await screen.findByRole("button", { name: "Download all documents" })).toBeTruthy();
  });

  it("toasts an error and recovers when the download fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ error: "unavailable" }, { status: 503 })));
    render(<EmployeeProfile employee={employee()} history={[]} activity={[]} />);
    await userEvent.click(screen.getByRole("button", { name: "Download all documents" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/could not download/i)));
    expect(save).not.toHaveBeenCalled();
    expect((screen.getByRole("button", { name: "Download all documents" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("is disabled with an explanation when no document has been submitted", () => {
    const none = documents.map((d) => ({ ...d, fileName: null, uploadedAt: null, validUntil: null, viewUrl: null, status: "Not provided yet" }));
    render(<EmployeeProfile employee={employee({ documents: none } as Partial<EmployeeDetail>)} history={[]} activity={[]} />);
    const button = screen.getByRole("button", { name: "Download all documents" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(screen.getByText("No documents have been submitted yet.")).toBeTruthy();
    expect(button.getAttribute("aria-describedby")).toBe(screen.getByText("No documents have been submitted yet.").id);
  });
});

it("edits the address in parts: the city list follows the province, and the whole address is sent", async () => {
  actions.saveSection.mockResolvedValue({ ok: true });
  const user = userEvent.setup();
  render(<EmployeeProfile employee={employee()} history={[]} activity={[]} />);
  await user.click(screen.getByRole("button", { name: "Edit Personal information" }));
  const dialog = screen.getByRole("dialog");
  expect((within(dialog).getByLabelText("House no. and street") as HTMLInputElement).value).toBe("Cainta, Rizal");
  const city = within(dialog).getByLabelText("City / municipality") as HTMLSelectElement;
  expect(city.options).toHaveLength(1);
  await user.selectOptions(within(dialog).getByLabelText("Province"), "Rizal");
  expect([...city.options].map(o => o.value)).toContain("Cainta");
  await user.selectOptions(city, "Cainta");
  await user.type(within(dialog).getByLabelText("ZIP code"), "19");
  await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
  expect(within(dialog).getByText("Use the 4-digit ZIP code.")).toBeTruthy();
  await user.type(within(dialog).getByLabelText("ZIP code"), "00");
  await user.selectOptions(within(dialog).getByLabelText("Province"), "Abra");
  expect(city.value).toBe("");
  await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
  expect(within(dialog).getByText("Choose a city or municipality.", { selector: "p" })).toBeTruthy();
  await user.selectOptions(within(dialog).getByLabelText("Province"), "Rizal");
  await user.selectOptions(city, "Cainta");
  await user.type(within(dialog).getByLabelText("Barangay"), "San Isidro");
  await user.clear(within(dialog).getByLabelText("Mobile"));
  await user.type(within(dialog).getByLabelText("Mobile"), "09172206612");
  await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
  expect(actions.saveSection).toHaveBeenCalledWith(58, "personal", { mobile: "09172206612", addressStreet: "Cainta, Rizal", addressBarangay: "San Isidro", addressProvince: "Rizal", addressCity: "Cainta", addressZip: "1900" }, undefined);
});

it("offers Relationship as a list, keeping an older free-text value as a choice", async () => {
  actions.saveSection.mockResolvedValue({ ok: true });
  const user = userEvent.setup();
  render(<EmployeeProfile employee={employee({ emergencyContact: { firstName: "Juan", middleName: null, lastName: "Santos", relationship: "Kuya", mobile: "09171111111" } })} history={[]} activity={[]} />);
  await user.click(screen.getByRole("button", { name: "Edit Emergency contact" }));
  const relationship = within(screen.getByRole("dialog")).getByLabelText("Relationship") as HTMLSelectElement;
  expect(relationship.value).toBe("Kuya");
  expect([...relationship.options].map(o => o.value)).toEqual(["", "Kuya", "Spouse", "Partner", "Parent", "Child", "Sibling", "Grandparent", "Relative", "Guardian", "Friend", "Other"]);
  await user.selectOptions(relationship, "Sibling");
  expect([...relationship.options].map(o => o.value)).not.toContain("Kuya");
  await user.click(screen.getByRole("button", { name: "Save changes" }));
  expect(actions.saveSection).toHaveBeenCalledWith(58, "emergencyContact", { relationship: "Sibling" }, undefined);
});

it("offers Status in Employment only once the person has started, never Onboarding", async () => {
  actions.saveSection.mockResolvedValue({ ok: true });
  const user = userEvent.setup();
  const { unmount } = render(<EmployeeProfile employee={employee()} history={[]} activity={[]} />);
  await user.click(screen.getByRole("button", { name: "Edit Employment" }));
  expect(within(screen.getByRole("dialog")).queryByLabelText(/^Status/)).toBeNull();
  unmount();
  const started = employee();
  render(<EmployeeProfile employee={{ ...started, employment: { ...started.employment, status: "Probationary" } }} history={[]} activity={[]} />);
  expect(screen.getByText("Probationary", { selector: "div" }).className).toContain("bg-badge-warning");
  await user.click(screen.getByRole("button", { name: "Edit Employment" }));
  const status = within(screen.getByRole("dialog")).getByLabelText(/^Status/) as HTMLSelectElement;
  expect([...status.options].map(o => o.value)).toEqual(["", "Probationary", "Regular", "Resigned", "Terminated", "AWOL"]);
  await user.selectOptions(status, "Resigned");
  await user.type(within(screen.getByRole("dialog")).getByLabelText("Effective date"), "2026-12-15");
  await user.click(screen.getByRole("button", { name: "Save changes" }));
  expect(actions.saveSection).toHaveBeenCalledWith(58, "employment", { status: "Resigned" }, "2026-12-15");
});
