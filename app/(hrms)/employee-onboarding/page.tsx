import Link from "next/link";
import { Suspense } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { StatusTabs } from "@/components/ui/status-tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CELL, HEAD, InfoNote, PAGE, PageHeader, PersonCell, TABLE_PANEL } from "@/components/hiring/parts";
import { RequestAccountDialog } from "@/components/employees/request-account-dialog";
import { NoAccountNeededButton, UndoNoAccountNeededButton } from "@/components/employees/no-account-needed-buttons";
import { OnboardingRowActions } from "@/components/employees/onboarding-row-actions";
import { ClickableRow } from "@/components/employees/onboarding-clickable-row";
import { OnboardingLive } from "@/components/employees/onboarding-live";
import { OnboardingSearch } from "@/components/employees/onboarding-search";
import { OnboardingPositionFilter } from "@/components/employees/onboarding-position-filter";
import { HeaderCheckbox, OnboardingSelection, RowCheckbox, SelectionBar } from "@/components/employees/onboarding-selection";
import { isSelectable } from "@/lib/onboarding-selection";
import { RequestStatusPanel } from "@/components/employees/request-status-panel";
import { EmployeeError, type OnboardingRow } from "@/lib/employees";
import { formatOfferDate } from "@/lib/offer-view";
import { ONBOARDING_TABS, accountNote, formatOnboardingSubtitle, onboardingFiltersOf, onboardingHref, onboardingPositionFromParam, onboardingSearchFromParam, onboardingTabFromParam, type OnboardingTab } from "@/lib/onboarding-view";
import { employeesForRequest } from "@/lib/portal/employees";
import { requireModule } from "@/lib/portal/staff";
import { cn } from "@/lib/utils";
import { OnboardingSkeleton } from "./onboarding-skeleton";

const TITLE = "Onboarding";
const BADGE = { "Not requested": "secondary", Requested: "warning", "Account created": "success", "No account needed": "secondary" } as const;

/**
 * What clicking a row opens: a row with an active request opens its status panel ("View request"); a row with other
 * actions opens them in a modal. Neither, and the row is not clickable. Renders no visible control of its own.
 */
function rowOpening(row: OnboardingRow, canAct: boolean) {
  const has = (action: OnboardingRow["actions"][number]) => row.actions.includes(action);
  const view = canAct && row.requestReference !== null && (row.accountState === "Requested" || row.accountState === "Account created");
  const others = canAct && (has("request") || has("no-account-needed") || has("undo-no-account-needed"));
  return { has, view, others, opens: view || others };
}

function RowOpens({ row, canAct }: { row: OnboardingRow; canAct: boolean }) {
  const { has, view, others } = rowOpening(row, canAct);
  if (view && !others) return <RequestStatusPanel employee={row} fromRow />;
  if (!view && !others) return null;
  return (
    <OnboardingRowActions name={row.name} employeeNumber={row.employeeNumber} accountState={row.accountState}>
      {has("request") && <RequestAccountDialog employee={row} />}
      {has("no-account-needed") && <NoAccountNeededButton employee={row} />}
      {view && <RequestStatusPanel employee={row} />}
      {has("undo-no-account-needed") && <UndoNoAccountNeededButton employee={row} />}
    </OnboardingRowActions>
  );
}

function NewHireTable({ rows, canAct }: { rows: OnboardingRow[]; canAct: boolean }) {
  return (
    <Table className={canAct ? "min-w-[1020px]" : "min-w-[980px]"}>
      <TableHeader>
        <TableRow className="border-border-subtle hover:bg-transparent">
          {canAct && <TableHead className={`${HEAD} w-[40px]`}><HeaderCheckbox /></TableHead>}
          <TableHead className={`${HEAD}`}>New hire</TableHead>
          <TableHead className={`${HEAD}`}>Position</TableHead>
          <TableHead className={`${HEAD}`}>Start date</TableHead>
          <TableHead className={`${HEAD}`}>Work email</TableHead>
          <TableHead className={`${HEAD}`}>User account</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => {
          const className = "scroll-mt-[80px] border-border-subtle target:bg-accent";
          const cells = (<>
            {canAct && <TableCell data-row-ignore className={`${CELL} w-[40px]`}>{isSelectable(row) && <RowCheckbox id={row.id} name={row.name} />}</TableCell>}
            <TableCell className={CELL}><PersonCell name={row.name} subtitle={row.employeeNumber} /></TableCell>
            <TableCell className={CELL}>
              <div className="flex flex-col gap-[2px]">
                <span>{row.position}</span>
                <span className="text-xs text-muted-foreground">{row.branch}</span>
              </div>
            </TableCell>
            <TableCell className={CELL}>
              <div className="flex flex-col gap-[2px]">
                <span>{formatOfferDate(row.startDate)}</span>
                {row.overdue && <span className="text-[11px] font-medium text-[#8a5a00]">Start date has passed</span>}
              </div>
            </TableCell>
            <TableCell className={cn(CELL, "text-[13px]")}>{row.workEmail}</TableCell>
            <TableCell className={CELL}>
              <div className="flex flex-col items-start gap-[4px]">
                <Badge variant={BADGE[row.accountState]}>{row.accountState}</Badge>
                <span className="text-[11px] text-muted-foreground">{accountNote(row)}</span>
                {canAct && row.declined && <RequestStatusPanel employee={row} history={{ reference: row.declined.reference }} />}
              </div>
              <RowOpens row={row} canAct={canAct} />
            </TableCell>
          </>);
          return rowOpening(row, canAct).opens
            ? <ClickableRow key={row.id} id={`employee-${row.id}`} label={`Open ${row.name}`} className={className}>{cells}</ClickableRow>
            : <TableRow key={row.id} id={`employee-${row.id}`} className={className}>{cells}</TableRow>;
        })}
      </TableBody>
    </Table>
  );
}

function SummaryCard({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="flex flex-col gap-[4px] rounded-xl border border-border bg-white px-[20px] py-[16px]">
      <p className="text-[13px] font-medium text-muted-foreground">{label}</p>
      <p className={cn("text-[26px] font-bold", tone)}>{value}</p>
    </div>
  );
}

async function Listing({ tab, search, position }: { tab: OnboardingTab; search?: string; position?: string }) {
  let result: Awaited<ReturnType<Awaited<ReturnType<typeof employeesForRequest>>["onboarding"]>>;
  try {
    result = await (await employeesForRequest()).onboarding(onboardingFiltersOf({ tab, search, position }));
  } catch (error) {
    if (!(error instanceof EmployeeError)) throw error;
    return (
      <>
        <PageHeader title={TITLE} subtitle={" "} />
        <Card className="rounded-xl shadow-none">
          <p role="alert" className="p-xl text-center text-destructive">The new hires could not be loaded. Please try again in a moment.</p>
        </Card>
      </>
    );
  }
  const { rows, counts, summary, canAct, positions } = result;
  const count: Record<OnboardingTab, number> = { All: counts.all, "Needs account": counts.needsAccount, Requested: counts.requested, "Account created": counts.accountCreated, "No account needed": counts.noAccountNeeded };
  const filtered = tab !== "All" || search !== undefined || position !== undefined;
  return (
    <OnboardingSelection rows={rows}>
      <PageHeader title={TITLE} subtitle={formatOnboardingSubtitle({ hires: counts.all, needsAccount: summary.needsAccount })} />
      <div className="grid gap-[16px] sm:grid-cols-3">
        <SummaryCard label="Needs account" value={summary.needsAccount} tone="text-[#8a5a00]" />
        <SummaryCard label="Requested, waiting for admin" value={summary.requested} tone="text-[#1d4f91]" />
        <SummaryCard label="Account created" value={summary.accountCreated} tone="text-[#15803d]" />
      </div>
      <StatusTabs label="Account state" active={tab}
        tabs={ONBOARDING_TABS.map((name) => ({ key: name, label: name, count: count[name], href: onboardingHref({ tab: name, search, position }) }))}>
        <div className="flex flex-wrap items-center gap-3">
          <div className="ml-auto flex flex-wrap items-center gap-3">
            <OnboardingPositionFilter tab={tab} search={search} position={position} positions={positions} />
            <OnboardingSearch tab={tab} search={search ?? ""} position={position} />
          </div>
        </div>
      </StatusTabs>
      {canAct && <SelectionBar />}
      <div className={TABLE_PANEL}>
        {rows.length === 0 ? (
          <div className="flex flex-col items-center gap-sm p-xl text-center text-muted-foreground">
            <p>{filtered ? "No new hires match these filters." : "No one is onboarding right now. People marked as hired in Offers appear here until they start."}</p>
            {filtered && <Button asChild variant="outline"><Link href="/employee-onboarding">Clear filters</Link></Button>}
          </div>
        ) : (
          <NewHireTable rows={rows} canAct={canAct} />
        )}
        <div className="py-3"><InfoNote>
          “Request user account” sends the new hire’s details to the admin portal. The admin creates the account and the login details are emailed to the employee. The status here updates automatically.
          Once their account exists (or no account is needed) and their start date has arrived, they move to Probationary (or Regular) on their own.
        </InfoNote></div>
      </div>
    </OnboardingSelection>
  );
}

export default async function Page({ searchParams }: PageProps<"/employee-onboarding">) {
  await requireModule("Employee Onboarding");
  const { status, q, position } = await searchParams;
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  return (
    <div className={PAGE}>
      <OnboardingLive />
      <Suspense fallback={<OnboardingSkeleton />}>
        <Listing tab={onboardingTabFromParam(first(status))} search={onboardingSearchFromParam(first(q))} position={onboardingPositionFromParam(first(position))} />
      </Suspense>
    </div>
  );
}
