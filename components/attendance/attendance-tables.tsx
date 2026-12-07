"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { StatusTabs } from "@/components/ui/status-tabs";
import { SEARCH_FORM, SEARCH_ICON, SEARCH_INPUT } from "@/components/hiring/parts";
import type { EmployeeWithoutBiometricId, ImportSummary } from "@/lib/attendance-page";
import { AttendanceNote } from "./attendance-note";
import { ImportsTable } from "./imports-table";
import { WithoutIdTable } from "./without-id-table";

export type AttendanceTab = "imports" | "without";
export const tabFromParam = (value: string | undefined): AttendanceTab => (value === "without" ? "without" : "imports");

const norm = (text: string) => text.trim().toLowerCase();

/**
 * The tab strip, the search and the table. The tab is the URL's (a link, so it is server-rendered and shareable); the search filters the rows already
 * on the page in the browser, so typing makes no request.
 */
export function AttendanceTables({ tab, imports, without, withoutCount }: { tab: AttendanceTab; imports: ImportSummary[]; without: EmployeeWithoutBiometricId[]; withoutCount: number }) {
  const [query, setQuery] = useState("");
  const needle = norm(query);
  const shownImports = needle ? imports.filter((row) => norm(row.fileName).includes(needle)) : imports;
  const shownWithout = needle ? without.filter((row) => norm(row.name).includes(needle) || norm(row.employeeNumber).includes(needle)) : without;
  return (
    <>
      <StatusTabs label="Attendance" active={tab} tabs={[
        { key: "imports", label: "Imports", count: imports.length, href: "/attendance" },
        { key: "without", label: "Without Biometric ID", count: withoutCount, href: "/attendance?tab=without" },
      ]}>
        <form role="search" className={SEARCH_FORM} onSubmit={(event) => event.preventDefault()}>
          <Search className={SEARCH_ICON} />
          <Input aria-label={tab === "imports" ? "Search imports" : "Search Employees"} placeholder={tab === "imports" ? "Search imports" : "Search name or ID"} maxLength={100}
            value={query} onChange={(event) => setQuery(event.target.value)} className={SEARCH_INPUT} />
        </form>
      </StatusTabs>
      <div className="flex flex-col gap-[14px] rounded-xl border border-[#e6e1ee] bg-white p-[20px]">
        {tab === "imports"
          ? <ImportsTable imports={shownImports} empty={needle ? "No import matches that search." : "No attendance has been imported yet."} />
          : <WithoutIdTable employees={shownWithout} empty={needle ? "No Employee matches that search." : "Every working Employee has a Biometric ID."} />}
        <AttendanceNote />
      </div>
    </>
  );
}
