// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EmployeeBranchFilter } from "@/components/employees/employee-branch-filter";
import { EmployeeExport } from "@/components/employees/employee-export";
import { EmployeeSearch } from "@/components/employees/employee-search";
import { EmployeeList } from "@/components/employees/employee-list";
import { branchFromParam, employeeExportHref, employeesHref, filtersOf, formatEmployeeSubtitle, searchFromParam, sortFromParam, statusCounts, statusFromParam, viewRows, type EmployeeSort, type StatusFilter } from "@/lib/employee-list-view";
import type { EmployeeStatus } from "@/lib/employee-fields";

const push = vi.fn();
const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace }) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

beforeEach(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: true, media: query, addEventListener: () => {}, removeEventListener: () => {} }));
});
afterEach(() => {
  cleanup();
  push.mockReset();
  replace.mockReset();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("keeps the view in the URL, leaving defaults out", () => {
  expect(employeesHref({})).toBe("/employee-information");
  expect(employeesHref({ status: "All", sort: "id" })).toBe("/employee-information");
  expect(employeesHref({ status: "Onboarding", branch: "Cainta branch", search: "maria", sort: "name" })).toBe("/employee-information?status=Onboarding&branch=Cainta+branch&q=maria&sort=name");
  expect(employeeExportHref({ status: "Regular", sort: "name" })).toBe("/api/employees/export?status=Regular");
  expect(employeeExportHref({})).toBe("/api/employees/export");
  expect(statusFromParam("AWOL")).toBe("AWOL");
  expect(statusFromParam("Active")).toBe("All");
  expect(statusFromParam(undefined)).toBe("All");
  expect(sortFromParam("manager")).toBe("manager");
  expect(sortFromParam("bogus")).toBe("id");
  expect(searchFromParam("  ")).toBeUndefined();
  expect(searchFromParam("x".repeat(500))).toHaveLength(100);
  expect(branchFromParam(" Cainta branch ")).toBe("Cainta branch");
  expect(filtersOf({ status: "Regular", sort: "name", branch: "B", search: "s" })).toEqual({ branch: "B", search: "s" });
});

it("filters by status and sorts in the browser, ties falling back to Employee ID", () => {
  const r = (employeeNumber: string, name: string, status: EmployeeStatus, startDate: string, manager: string) => ({ employeeNumber, name, status, startDate, manager });
  const rows = [r("BR-EMP-0003", "carla", "Regular", "2026-01-05", "Zed"), r("BR-EMP-0001", "Ben", "Probationary", "2026-03-01", "ann"),
    r("BR-EMP-0002", "Ana", "Regular", "2026-03-01", "Ann")];
  const ids = (status: StatusFilter, sort: EmployeeSort) => viewRows(rows, status, sort).map(x => x.employeeNumber);
  expect(ids("All", "id")).toEqual(["BR-EMP-0001", "BR-EMP-0002", "BR-EMP-0003"]);
  expect(ids("All", "name")).toEqual(["BR-EMP-0002", "BR-EMP-0001", "BR-EMP-0003"]);
  expect(ids("All", "start")).toEqual(["BR-EMP-0001", "BR-EMP-0002", "BR-EMP-0003"]);
  expect(ids("All", "manager")).toEqual(["BR-EMP-0001", "BR-EMP-0002", "BR-EMP-0003"]);
  expect(ids("Regular", "name")).toEqual(["BR-EMP-0002", "BR-EMP-0003"]);
  expect(ids("AWOL", "id")).toEqual([]);
  expect(rows[0].employeeNumber).toBe("BR-EMP-0003");
  expect(statusCounts(rows)).toEqual({ All: 3, Onboarding: 0, Probationary: 1, Regular: 2, Resigned: 0, Terminated: 0, AWOL: 0 });
});

it("words the summary line like the design", () => {
  expect(formatEmployeeSubtitle({ employees: 42, onboarding: 3, missingDocuments: 2 })).toBe("42 employees · 3 still onboarding · 2 with missing documents");
  expect(formatEmployeeSubtitle({ employees: 1, onboarding: 0, missingDocuments: 0 })).toBe("1 employee · 0 still onboarding · 0 with missing documents");
});

it("searches after a pause, keeping status, sort and Branch, and never on a timer when nothing changed", () => {
  vi.useFakeTimers();
  render(<EmployeeSearch status="Regular" sort="name" branch="Cainta branch" search="" />);
  fireEvent.change(screen.getByRole("textbox", { name: /search employees/i }), { target: { value: "BR-EMP-0001 " } });
  act(() => { vi.advanceTimersByTime(299); });
  expect(replace).not.toHaveBeenCalled();
  act(() => { vi.advanceTimersByTime(2); });
  expect(replace).toHaveBeenCalledWith("/employee-information?status=Regular&branch=Cainta+branch&q=BR-EMP-0001&sort=name", { scroll: false });
  act(() => { vi.advanceTimersByTime(5000); });
  expect(replace).toHaveBeenCalledTimes(1);
});

it("does not navigate for the search the URL already shows", () => {
  vi.useFakeTimers();
  render(<EmployeeSearch status="All" search="maria" />);
  act(() => { vi.advanceTimersByTime(1000); });
  expect(replace).not.toHaveBeenCalled();
});

it("chooses a Branch, keeping status and search, or goes back to All branches", async () => {
  const user = userEvent.setup();
  render(<EmployeeBranchFilter status="Onboarding" search="maria" branch="Cainta branch" options={["Cainta branch", "Main kitchen"]} />);
  await user.click(screen.getByRole("button", { name: /filter by branch/i }));
  await user.click(await screen.findByRole("menuitem", { name: "Main kitchen" }));
  expect(push).toHaveBeenCalledWith("/employee-information?status=Onboarding&branch=Main+kitchen&q=maria");
  await user.click(screen.getByRole("button", { name: /filter by branch/i }));
  await user.click(await screen.findByRole("menuitem", { name: "All branches" }));
  expect(push).toHaveBeenLastCalledWith("/employee-information?status=Onboarding&q=maria");
});

it("shows All branches by default", () => {
  render(<EmployeeBranchFilter status="All" options={["Cainta branch"]} />);
  expect(screen.getByRole("button", { name: /filter by branch/i }).textContent).toBe("Branch:All branches");
});

it("exports the current view and says so when the download fails", async () => {
  const user = userEvent.setup();
  const fetchMock = vi.fn().mockResolvedValue(new Response("nope", { status: 503 }));
  vi.stubGlobal("fetch", fetchMock);
  render(<EmployeeExport status="Onboarding" branch="Cainta branch" search="maria" />);
  await user.click(screen.getByRole("button", { name: /export/i }));
  expect(fetchMock).toHaveBeenCalledWith("/api/employees/export?status=Onboarding&branch=Cainta+branch&q=maria");
  expect((await screen.findByRole("alert")).textContent).toContain("The export could not be downloaded");
  expect((screen.getByRole("button", { name: /export/i }) as HTMLButtonElement).disabled).toBe(false);
});

it("filters by status and sorts without a request, mirroring the choice into the URL", async () => {
  const user = userEvent.setup();
  const replaceState = vi.spyOn(window.history, "replaceState");
  const base = { accountNotSetUp: false, initials: "", email: "x@example.test", position: "Cashier", department: null, branch: "Cainta branch", documentsSubmitted: 7, documentsTotal: 7, documentsMissing: 0, documentsLabel: "7/7 complete" };
  const rows = [
    { ...base, id: 1, employeeNumber: "BR-EMP-0001", name: "Maria Santos", manager: "Liza", startDate: "2026-01-01", status: "Onboarding" as const },
    { ...base, id: 2, employeeNumber: "BR-EMP-0002", name: "Ana Reyes", manager: "Ben", startDate: "2026-02-01", status: "Resigned" as const },
    { ...base, id: 3, employeeNumber: "BR-EMP-0003", name: "Carlo Cruz", manager: "Ben", startDate: "2026-03-01", status: "Resigned" as const },
  ];
  render(<EmployeeList title="Employee information" subtitle="" rows={rows} branches={[]} branch="Cainta branch" initialStatus="All" initialSort="id" />);
  const names = () => screen.getAllByRole("row").slice(1).map(r => r.querySelector("a")?.textContent);
  expect(names()).toEqual(["Maria Santos", "Ana Reyes", "Carlo Cruz"]);
  await user.click(screen.getByRole("tab", { name: /^Resigned/ }));
  expect(names()).toEqual(["Ana Reyes", "Carlo Cruz"]);
  expect(replaceState).toHaveBeenLastCalledWith(null, "", "/employee-information?status=Resigned&branch=Cainta+branch");
  await user.click(screen.getByRole("button", { name: /sort employees/i }));
  await user.click(await screen.findByRole("menuitem", { name: /start date/i }));
  expect(names()).toEqual(["Carlo Cruz", "Ana Reyes"]);
  expect(replaceState).toHaveBeenLastCalledWith(null, "", "/employee-information?status=Resigned&branch=Cainta+branch&sort=start");
  expect(push).not.toHaveBeenCalled();
  expect(replace).not.toHaveBeenCalled();
  await user.click(screen.getByRole("tab", { name: /^AWOL/ }));
  expect(screen.getByText("No employees match these filters.")).toBeTruthy();
});

it("flags an imported Employee with no Portal account as Account not set up, and shows a missing manager as a dash", () => {
  const row = { accountNotSetUp: true, initials: "MS", email: "m@example.test", position: "Cashier", department: null, branch: "Cainta", documentsSubmitted: 0, documentsTotal: 7, documentsMissing: 7,
    documentsLabel: "0/7 · 7 missing", id: 1, employeeNumber: "AA-1", name: "Maria Santos", manager: "", startDate: "2024-01-15", status: "Regular" as const };
  render(<EmployeeList title="Employee information" subtitle="" rows={[row, { ...row, id: 2, name: "Ana Reyes", accountNotSetUp: false }]} branches={[]} initialStatus="All" initialSort="id" />);
  expect(screen.getAllByText("Account not set up")).toHaveLength(1);
  expect(screen.getAllByText("—").length).toBeGreaterThan(0);
});
