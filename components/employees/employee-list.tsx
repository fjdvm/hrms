"use client";

import Link from "next/link";
import { useState } from "react";
import { FileText } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CELL, HEAD, InfoNote, PageHeader, PersonCell } from "@/components/hiring/parts";
import { EMPLOYEE_SORTS, STATUS_BADGE, STATUS_FILTERS, employeesHref, statusCounts, viewRows, type EmployeeSort, type StatusFilter } from "@/lib/employee-list-view";
import type { EmployeeListRow } from "@/lib/employees";
import { formatOfferDate } from "@/lib/offer-view";
import { cn } from "@/lib/utils";
import { EmployeeBranchFilter } from "./employee-branch-filter";
import { EmployeeExport } from "./employee-export";
import { EmployeeSearch } from "./employee-search";
import { ViewDropdown } from "./view-dropdown";

function EmployeeTable({ rows }: { rows: EmployeeListRow[] }) {
  return (
    <Table className="w-full min-w-[1080px] table-fixed">
      <TableHeader>
        <TableRow className="border-border-subtle hover:bg-transparent">
          <TableHead className={`${HEAD} w-[24%]`}>Employee</TableHead>
          <TableHead className={`${HEAD} w-[11%]`}>Employee ID</TableHead>
          <TableHead className={`${HEAD} w-[13%]`}>Position</TableHead>
          <TableHead className={`${HEAD} w-[11%]`}>Branch</TableHead>
          <TableHead className={`${HEAD} w-[11%]`}>Manager</TableHead>
          <TableHead className={`${HEAD} w-[10%]`}>Start date</TableHead>
          <TableHead className={`${HEAD} w-[11%]`}>Documents</TableHead>
          <TableHead className={`${HEAD} w-[9%] text-right`}>Status</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((employee) => (
          <TableRow key={employee.id} className="relative border-border-subtle">
            <TableCell className={`${CELL} pr-[16px]`}><PersonCell name={employee.name} subtitle={employee.email} href={`/employee-information/${employee.id}`} /></TableCell>
            <TableCell className={`${CELL} truncate pr-[12px] font-medium`}>{employee.employeeNumber}</TableCell>
            <TableCell className={`${CELL} pr-[12px]`}>
              <div className="flex min-w-0 flex-col gap-[2px]">
                <span className="truncate" title={employee.position}>{employee.position}</span>
                {employee.department && <span className="truncate text-xs text-muted-foreground">{employee.department}</span>}
              </div>
            </TableCell>
            <TableCell className={`${CELL} truncate pr-[12px]`} title={employee.branch}>{employee.branch}</TableCell>
            <TableCell className={`${CELL} truncate pr-[12px]`} title={employee.manager}>{employee.manager}</TableCell>
            <TableCell className={`${CELL} pr-[12px]`}>{formatOfferDate(employee.startDate)}</TableCell>
            <TableCell className={`${CELL} pr-[12px]`}>
              <span className={cn("flex items-center gap-[6px] text-[13px] font-medium", employee.documentsMissing === 0 ? "text-[#15803d]" : "text-[#8a5a00]")}>
                <FileText className="size-[14px] shrink-0" aria-hidden />
                <span className="truncate">{employee.documentsLabel}</span>
              </span>
            </TableCell>
            <TableCell className={`${CELL} text-right`}><Badge variant={STATUS_BADGE[employee.status]}>{employee.status}</Badge></TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/**
 * The Employee list below the header. Branch and search came from the server; status and sort are applied here, in the browser,
 * over the rows already loaded, and are mirrored into the URL without a request so a refresh or a shared link keeps them.
 */
export function EmployeeList({ title, subtitle, rows, branches, branch, search, initialStatus, initialSort }: {
  title: string; subtitle: string; rows: EmployeeListRow[]; branches: string[]; branch?: string; search?: string;
  initialStatus: StatusFilter; initialSort: EmployeeSort;
}) {
  const [status, setStatus] = useState(initialStatus);
  const [sort, setSort] = useState(initialSort);
  const remember = (next: { status: StatusFilter; sort: EmployeeSort }) => {
    window.history.replaceState(null, "", employeesHref({ ...next, branch, search }));
  };
  const chooseStatus = (next: StatusFilter) => { setStatus(next); remember({ status: next, sort }); };
  const chooseSort = (next: EmployeeSort) => { setSort(next); remember({ status, sort: next }); };

  const counts = statusCounts(rows);
  const shown = viewRows(rows, status, sort);
  const filtered = status !== "All" || branch !== undefined || search !== undefined;

  return (
    <>
      <PageHeader title={title} subtitle={subtitle}>
        <EmployeeExport status={status} branch={branch} search={search} />
      </PageHeader>
      <div className="flex flex-wrap items-center justify-between gap-[12px]">
        <div className="flex flex-wrap items-center gap-[12px]">
          <ViewDropdown label="Status" ariaLabel="Filter by status" value={status} onChoose={chooseStatus}
            options={STATUS_FILTERS.map((s) => ({ value: s, label: s, count: counts[s] }))} />
          <EmployeeBranchFilter status={status} sort={sort} branch={branch} search={search} options={branches} />
          <ViewDropdown label="Sort" ariaLabel="Sort employees" value={sort} onChoose={chooseSort}
            options={EMPLOYEE_SORTS.map(({ value, label }) => ({ value, label }))} />
        </div>
        <EmployeeSearch status={status} sort={sort} branch={branch} search={search ?? ""} />
      </div>
      <Card className="flex flex-col gap-[14px] overflow-auto rounded-xl p-[20px] shadow-none">
        {shown.length === 0 ? (
          <div className="flex flex-col items-center gap-sm p-xl text-center text-muted-foreground">
            <p>{filtered ? "No employees match these filters." : "No one has been hired yet. Mark an accepted offer as hired and their employee record appears here."}</p>
            {filtered && <Button asChild variant="outline"><Link href="/employee-information">Clear filters</Link></Button>}
          </div>
        ) : (
          <EmployeeTable rows={shown} />
        )}
        <InfoNote>
          People move here automatically when they’re marked as hired in Offers. Onboarding switches to Probationary (or Regular, with no
          probation) once their account exists (or no account is needed) and their start date has arrived.
        </InfoNote>
      </Card>
    </>
  );
}
