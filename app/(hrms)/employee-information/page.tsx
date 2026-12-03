import { Suspense } from "react";
import { Card } from "@/components/ui/card";
import { PAGE, PageHeader } from "@/components/hiring/parts";
import { EmployeeList } from "@/components/employees/employee-list";
import { branchFromParam, filtersOf, formatEmployeeSubtitle, searchFromParam, sortFromParam, statusFromParam, type EmployeeSort, type StatusFilter } from "@/lib/employee-list-view";
import { EmployeeError } from "@/lib/employees";
import { employeesForRequest } from "@/lib/portal/employees";
import { requireModule } from "@/lib/portal/staff";
import { EmployeeListSkeleton } from "./employee-list-skeleton";

const TITLE = "Employee information";

/** Loads every row for the Branch and search; status and sort are applied in the browser by EmployeeList. */
async function Listing({ status, sort, branch, search }: { status: StatusFilter; sort: EmployeeSort; branch?: string; search?: string }) {
  let result: Awaited<ReturnType<Awaited<ReturnType<typeof employeesForRequest>>["list"]>>;
  try {
    result = await (await employeesForRequest()).list(filtersOf({ branch, search }));
  } catch (error) {
    if (!(error instanceof EmployeeError)) throw error;
    return (
      <>
        <PageHeader title={TITLE} subtitle={" "} />
        <Card className="rounded-xl shadow-none">
          <p role="alert" className="p-xl text-center text-destructive">The employee list could not be loaded. Please try again in a moment.</p>
        </Card>
      </>
    );
  }
  const { rows, summary, branches } = result;
  return (
    // A new server render (Branch, search, Clear filters) starts from the URL's status and sort again.
    <EmployeeList key={[status, sort, branch, search].join("|")} title={TITLE} subtitle={formatEmployeeSubtitle(summary)}
      rows={rows} branches={branches} branch={branch} search={search} initialStatus={status} initialSort={sort} />
  );
}

export default async function Page({ searchParams }: PageProps<"/employee-information">) {
  await requireModule("Employee Information");
  const { status, sort, branch, q } = await searchParams;
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  return (
    <div className={PAGE}>
      <Suspense fallback={<EmployeeListSkeleton />}>
        <Listing status={statusFromParam(first(status))} sort={sortFromParam(first(sort))} branch={branchFromParam(first(branch))} search={searchFromParam(first(q))} />
      </Suspense>
    </div>
  );
}
