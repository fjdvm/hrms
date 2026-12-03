import { EMPLOYEE_STATUSES, type EmployeeStatus } from "./employee-fields";
import type { EmployeeListFilters, EmployeeListRow } from "./employees";

/** Status and sort run in the browser over the rows already on the page; Branch and search narrow on the server. */
export const STATUS_FILTERS = ["All", ...EMPLOYEE_STATUSES] as const;
export type StatusFilter = (typeof STATUS_FILTERS)[number];
export const EMPLOYEE_SORTS = [
  { value: "id", label: "Employee ID" },
  { value: "name", label: "Name (A–Z)" },
  { value: "start", label: "Start date (newest)" },
  { value: "manager", label: "Manager (A–Z)" },
] as const;
export type EmployeeSort = (typeof EMPLOYEE_SORTS)[number]["value"];

/** An unknown or missing status or sort in the URL means the default. */
export const statusFromParam = (value: string | undefined): StatusFilter => STATUS_FILTERS.find((s) => s === value) ?? "All";
export const sortFromParam = (value: string | undefined): EmployeeSort => EMPLOYEE_SORTS.find((s) => s.value === value)?.value ?? "id";
/** Blank search or Branch in the URL means none. Over-long values are cut so a hand-edited URL never errors the page. */
export const searchFromParam = (value: string | undefined) => value?.trim().slice(0, 100) || undefined;
export const branchFromParam = (value: string | undefined) => value?.trim().slice(0, 100) || undefined;

export type EmployeeView = { status?: StatusFilter; sort?: EmployeeSort; branch?: string; search?: string };
const query = ({ status, sort, branch, search }: EmployeeView) => {
  const params = new URLSearchParams();
  if (status && status !== "All") params.set("status", status);
  if (branch) params.set("branch", branch);
  if (search) params.set("q", search);
  if (sort && sort !== "id") params.set("sort", sort);
  return params.toString();
};
/** The list URL for a view; defaults are left out so the plain list keeps its plain link. */
export const employeesHref = (view: EmployeeView) => (query(view) ? `/employee-information?${query(view)}` : "/employee-information");
/** The CSV download for a view: the same rows as the list shows. */
export const employeeExportHref = (view: EmployeeView) => {
  const q = query({ ...view, sort: undefined });
  return q ? `/api/employees/export?${q}` : "/api/employees/export";
};
export const employeeExportFileName = (now: Date) => `employees-${now.toLocaleDateString("en-CA", { timeZone: "Asia/Manila" })}.csv`;
/** What the server narrows by: Branch and search only. */
export const filtersOf = ({ branch, search }: EmployeeView): EmployeeListFilters => ({ branch, search });

const byText = (a: string, b: string) => a.localeCompare(b, "en", { sensitivity: "base" });
/** The rows a status and sort show, without changing the input. Ties fall back to Employee ID. */
export function viewRows<T extends Pick<EmployeeListRow, "status" | "employeeNumber" | "name" | "startDate" | "manager">>(rows: T[], status: StatusFilter, sort: EmployeeSort): T[] {
  const compare: Record<EmployeeSort, (a: T, b: T) => number> = {
    id: () => 0,
    name: (a, b) => byText(a.name, b.name),
    start: (a, b) => b.startDate.localeCompare(a.startDate),
    manager: (a, b) => byText(a.manager, b.manager),
  };
  return rows.filter((row) => status === "All" || row.status === status)
    .sort((a, b) => compare[sort](a, b) || a.employeeNumber.localeCompare(b.employeeNumber));
}
export const statusCounts = (rows: Pick<EmployeeListRow, "status">[]) =>
  Object.fromEntries(STATUS_FILTERS.map((s) => [s, s === "All" ? rows.length : rows.filter((r) => r.status === s).length])) as Record<StatusFilter, number>;

/** Badge colour per status: starting out, settled, and gone. */
export const STATUS_BADGE: Record<EmployeeStatus, "info" | "warning" | "success" | "secondary" | "destructive"> = {
  Onboarding: "info", Probationary: "warning", Regular: "success", Resigned: "secondary", Terminated: "destructive", AWOL: "destructive",
};

/** "42 employees · 3 still onboarding · 2 with missing documents". */
export function formatEmployeeSubtitle({ employees, onboarding, missingDocuments }: { employees: number; onboarding: number; missingDocuments: number }) {
  return `${employees} ${employees === 1 ? "employee" : "employees"} · ${onboarding} still onboarding · ${missingDocuments} with missing documents`;
}
