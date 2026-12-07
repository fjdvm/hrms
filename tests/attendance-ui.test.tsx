// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AttendanceHeader } from "@/components/attendance/attendance-header";
import { AttendanceStats } from "@/components/attendance/attendance-stats";
import { AttendanceTables, tabFromParam } from "@/components/attendance/attendance-tables";
import { AttendanceBodySkeleton } from "@/components/attendance/attendance-skeleton";
import type { EmployeeWithoutBiometricId, ImportSummary } from "@/lib/attendance-page";

afterEach(cleanup);

const IMPORTS: ImportSummary[] = [
  { id: 2, fileName: "All_Report_November_2026.xls", from: "2026-11-01", to: "2026-11-27", people: 13, rows: 351, rejected: 6, importedByName: "Jude Nitram", importedAt: "2026-12-05 14:41" },
  { id: 1, fileName: "Attendance_Oct_2026.xls", from: "2026-10-01", to: "2026-10-31", people: 13, rows: 403, rejected: 12, importedByName: "Jude Nitram", importedAt: "2026-11-02 09:05" },
];
const WITHOUT: EmployeeWithoutBiometricId[] = [
  { id: 4, employeeNumber: "BR-EMP-0004", name: "Ana Reyes", position: "Cashier" },
  { id: 9, employeeNumber: "BR-EMP-0009", name: "Ben Lim", position: "Head Cook" },
];

describe("the stat cards", () => {
  it("show the latest period, how many working Employees have a Biometric ID, and how many still need one", () => {
    render(<AttendanceStats overview={{ latestPeriod: { from: "2026-11-01", to: "2026-11-27" }, withBiometricId: 13, working: 16 }} />);
    expect(screen.getByText("Latest period imported").nextElementSibling?.textContent).toBe("1 – 27 Nov");
    expect(screen.getByText("People with a Biometric ID").nextElementSibling?.textContent).toBe("13 of 16");
    expect(screen.getByText("Needs attention").nextElementSibling?.textContent).toBe("3");
  });

  it("show a dash and zeros, not blanks, before any import and with nobody employed", () => {
    render(<AttendanceStats overview={{ latestPeriod: null, withBiometricId: 0, working: 0 }} />);
    expect(screen.getByText("Latest period imported").nextElementSibling?.textContent).toBe("—");
    expect(screen.getByText("People with a Biometric ID").nextElementSibling?.textContent).toBe("0 of 0");
    expect(screen.getByText("Needs attention").nextElementSibling?.textContent).toBe("0");
  });
});

describe("the Imports tab", () => {
  const imports = () => render(<AttendanceTables tab="imports" imports={IMPORTS} without={WITHOUT} withoutCount={3} />);

  it("lists each past import with its period, people, rows, rejected, who and when, and counts both tabs", () => {
    imports();
    const row = screen.getByText("All_Report_November_2026.xls").closest("tr") as HTMLElement;
    expect(within(row).getAllByRole("cell").map((c) => c.textContent)).toEqual(["All_Report_November_2026.xls", "1 – 27 Nov 2026", "13", "351", "6", "Jude Nitram", "5 Dec, 2:41 PM"]);
    expect(screen.getByRole("link", { name: /^Imports/ }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: /^Imports/ }).textContent).toContain("2");
    expect(screen.getByRole("link", { name: /Without Biometric ID/ }).textContent).toContain("3");
    expect(screen.getByRole("link", { name: /Without Biometric ID/ }).getAttribute("href")).toBe("/attendance?tab=without");
  });

  it("shows the info note, and an empty state when there are no imports", () => {
    const { unmount } = imports();
    expect(screen.getByRole("note").textContent).toContain("matched by Biometric ID, never by the name in the file");
    unmount();
    render(<AttendanceTables tab="imports" imports={[]} without={[]} withoutCount={0} />);
    expect(screen.getByText("No attendance has been imported yet.")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("filters the rows in the browser by file name, and says so when nothing matches", async () => {
    imports();
    await userEvent.type(screen.getByLabelText("Search imports"), "oct");
    expect(screen.queryByText("All_Report_November_2026.xls")).toBeNull();
    expect(screen.getByText("Attendance_Oct_2026.xls")).toBeTruthy();
    await userEvent.clear(screen.getByLabelText("Search imports"));
    await userEvent.type(screen.getByLabelText("Search imports"), "zzz");
    expect(screen.getByText("No import matches that search.")).toBeTruthy();
  });
});

describe("the Without Biometric ID tab", () => {
  it("lists working Employees with no ID, each linking to the record, and filters by name or Employee ID", async () => {
    render(<AttendanceTables tab="without" imports={IMPORTS} without={WITHOUT} withoutCount={2} />);
    expect(screen.getByRole("link", { name: "Ana Reyes" }).getAttribute("href")).toBe("/employee-information/4");
    expect(screen.getByRole("link", { name: /Without Biometric ID/ }).getAttribute("aria-current")).toBe("page");
    await userEvent.type(screen.getByLabelText("Search Employees"), "0009");
    expect(screen.queryByText("Ana Reyes")).toBeNull();
    expect(screen.getByText("Ben Lim")).toBeTruthy();
  });

  it("congratulates nobody but says plainly when everyone has an ID", () => {
    render(<AttendanceTables tab="without" imports={[]} without={[]} withoutCount={0} />);
    expect(screen.getByText("Every working Employee has a Biometric ID.")).toBeTruthy();
  });
});

describe("the page frame", () => {
  it("takes the tab from the URL, defaulting to Imports for anything else", () => {
    expect(tabFromParam("without")).toBe("without");
    expect(["imports", "x", undefined, ""].map(tabFromParam)).toEqual(["imports", "imports", "imports", "imports"]);
  });

  it("keeps Export payroll inputs disabled until its dialog arrives, enables Import attendance, and reuses one skeleton", () => {
    render(<AttendanceHeader />);
    expect(screen.getByRole("heading", { name: "Attendance" })).toBeTruthy();
    expect((screen.getByRole("button", { name: "Export payroll inputs" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Import attendance" }) as HTMLButtonElement).disabled).toBe(false);
    cleanup();
    render(<AttendanceBodySkeleton />);
    expect(screen.getByLabelText("Loading attendance").getAttribute("aria-busy")).toBe("true");
  });
});
