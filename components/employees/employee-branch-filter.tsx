"use client";

import { useRouter } from "next/navigation";
import { employeesHref, type EmployeeSort, type StatusFilter } from "@/lib/employee-list-view";
import { ViewDropdown } from "./view-dropdown";

/** Branch lives in the URL beside status, sort and search; choosing one keeps them. The server narrows by it. */
export function EmployeeBranchFilter({ status, sort, branch, search, options }: { status?: StatusFilter; sort?: EmployeeSort; branch?: string; search?: string; options: string[] }) {
  const router = useRouter();
  return (
    <ViewDropdown label="Branch" ariaLabel="Filter by branch" value={branch}
      options={[{ value: undefined, label: "All branches" }, ...options.map((option) => ({ value: option as string | undefined, label: option }))]}
      onChoose={(next) => router.push(employeesHref({ status, sort, branch: next, search }))} />
  );
}
