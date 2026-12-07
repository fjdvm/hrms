import Link from "next/link";
import { ClipboardCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BackLink, ProfileColumns } from "@/components/hiring/parts";
import { initialsOf } from "@/lib/hiring-mock";
import type { EmployeeAudit, EmployeeDetail, EmployeeHistory } from "@/lib/employees";
import { initialValues } from "@/lib/employee-edit-form";
import { ChangeStartDate } from "./change-start-date";
import { AccessPendingBanner } from "./access-pending-banner";
import { PortalAccessBanner } from "@/components/employees/portal-access-banner";
import type { ActiveNotice } from "@/lib/portal-access-notice";
import { noticeChip } from "@/lib/portal-access-notice-view";
import type { PendingCutOff } from "@/lib/access-cutoff-read";
import { pendingChip } from "@/lib/access-cutoff-view";
import { CoeHistory } from "./coe-history";
import { IssueCoe } from "./issue-coe";
import { RecordResignation } from "./record-resignation";
import type { CoeSummary } from "@/lib/coe-read";
import type { CoeDialog } from "@/lib/employee-coe";
import { RehireNotice } from "./rehire-links";
import type { RehireLinks } from "@/lib/employee-rehire-read";
import { ResignationBanner } from "./resignation-banner";
import { HoldBadge, HoldBanner } from "@/components/retention/hold-banner";
import { HoldDialog } from "@/components/retention/hold-dialog";
import type { EraseOffer } from "@/lib/retention/erase";

const NO_ERASE: EraseOffer = { ok: false, hint: "Not available right now." };
import type { HoldSummary } from "@/lib/retention/holds-terms";
import { RESIGNING_STATUSES, type ResignationSummary } from "@/lib/resignation-terms";
import { activeResignation, resigningChip } from "@/lib/resignation-view";
import { EditSectionButton } from "./edit-section";
import { StartDateHistory } from "./start-date-history";
import { EmployeeActivity, EmploymentHistory } from "./employee-timeline";
import { ONBOARDING_ROW_URL, headerSubtitle, submittedCount } from "@/lib/employee-view";
import { EmployeeTabs } from "./employee-tabs";
import { DocumentsTable } from "./employee-documents";
import { STATUS_BADGE } from "@/lib/employee-list-view";
import { Contract, DocumentsCard, EmergencyContact, Employment, GovernmentIdsSection, PersonalInformation } from "./employee-sections";

export function EmployeeProfile({ employee, history, activity, training, resignations = [], today = "", accessPending = null, portalNotice = null, portalUsersUrl = null, coe = null, rehire = null, hold = null, erase = NO_ERASE }: { employee: EmployeeDetail; history: EmployeeHistory[]; activity: EmployeeAudit[]; training?: React.ReactNode; resignations?: ResignationSummary[]; today?: string; accessPending?: PendingCutOff | null; portalNotice?: ActiveNotice | null; portalUsersUrl?: string | null; coe?: { facts: CoeDialog; coes: CoeSummary[]; now: string } | null; rehire?: RehireLinks | null; hold?: HoldSummary | null; erase?: EraseOffer }) {
  const { personal, employment, documents, canEdit } = employee;
  const edit = (section: Parameters<typeof initialValues>[0], allowed = true) => allowed
    ? <EditSectionButton employeeId={employee.id} section={section} initial={initialValues(section, employee)} subject={`${personal.name} · ${employee.employeeNumber}`} /> : undefined;
  // Change start date is for an Onboarding Employee only; the history stays once there is any. The server enforces both.
  const onboarding = employment.status === "Onboarding";
  const startDateTools = canEdit.employment && (onboarding || employment.startDateChanges > 0) ? (
    <>
      {onboarding && <ChangeStartDate employeeId={employee.id} name={personal.name} position={employment.position} startDate={employment.startDate} probationEnd={employment.probationEndDate} changes={employment.startDateChanges} />}
      {employment.startDateChanges > 0 && <StartDateHistory employeeId={employee.id} name={personal.name} position={employment.position} changes={employment.startDateChanges} />}
    </>
  ) : undefined;
  // Recording a resignation is for a Probationary or Regular Employee with none active; the server enforces it. The banner shows the true state.
  const resigning = activeResignation(resignations);
  const canRecord = canEdit.employment && !resigning && (RESIGNING_STATUSES as readonly string[]).includes(employment.status);
  return (
    <>
      <BackLink href="/employee-information">Employee information</BackLink>
      {/* Phone: avatar and name on one row, the subtitle under them, the two buttons full width. From `sm` up it is the single row it always was. */}
      <div className="grid grid-cols-[auto_1fr] items-center gap-x-[14px] gap-y-[12px] sm:flex sm:flex-wrap sm:gap-[16px]">
        <span aria-hidden className="flex size-[56px] shrink-0 items-center justify-center rounded-full bg-[#efe6f8] text-lg font-semibold text-[#5b2a86]">{initialsOf(personal.name)}</span>
        <div className="contents sm:flex sm:min-w-0 sm:flex-1 sm:flex-col sm:gap-[4px]">
          <div className="flex min-w-0 flex-col items-start gap-[6px] sm:flex-row sm:flex-wrap sm:items-center sm:gap-[10px]">
            <h1 className="min-w-0 break-words text-[22px] font-semibold text-[#1f1a2e] sm:text-2xl">{personal.name}</h1>
            <Badge variant={STATUS_BADGE[employment.status]}>{employment.status}</Badge>
            {employee.accountNotSetUp && <span className="rounded-full bg-amber-50 px-[8px] py-[2px] text-[11px] font-medium text-amber-900 ring-1 ring-amber-200">Account not set up</span>}
            {accessPending && <span className="rounded-full bg-red-50 px-[8px] py-[2px] text-[11px] font-medium text-red-900 ring-1 ring-red-200">{pendingChip(accessPending)}</span>}
            {portalNotice && <span className="rounded-full bg-amber-50 px-[8px] py-[2px] text-[11px] font-medium text-amber-900 ring-1 ring-amber-200">{noticeChip(portalNotice)}</span>}
            {hold && <HoldBadge />}
            {resigning && <span className="rounded-full bg-amber-50 px-[8px] py-[2px] text-[11px] font-medium text-amber-900 ring-1 ring-amber-200">{resigningChip(resigning.lastWorkingDay)}</span>}
          </div>
          <p className="col-span-2 text-[13px] leading-[18px] text-[#6e6680] sm:col-auto sm:text-sm sm:leading-5">{headerSubtitle(employee)}</p>
        </div>
        <Button asChild variant="outline" className="col-span-2 h-auto w-full rounded-lg border-[#e6e1ee] px-[14px] py-[9px] shadow-none sm:col-auto sm:w-auto">
          <Link href={ONBOARDING_ROW_URL(employee.id)}><ClipboardCheck /> View onboarding</Link>
        </Button>
        {coe && employment.status !== "Onboarding" && <IssueCoe employeeId={employee.id} facts={coe.facts} />}
        {canRecord && <RecordResignation employeeId={employee.id} name={personal.name} position={employment.position} status={employment.status} />}
        {!hold && <HoldDialog kind="employee" subjectId={String(employee.id)} subtitle={`${personal.name} · ${employment.position} · ${employment.status}`} today={today} erase={erase} />}
        <EditSectionButton primary className="col-span-2 w-full sm:col-auto sm:w-auto" label="Edit details" employeeId={employee.id} section="personal" initial={initialValues("personal", employee)} />
      </div>
      {rehire && <RehireNotice links={rehire} />}
      {hold && <HoldBanner kind="employee" subjectId={String(employee.id)} hold={hold} />}
      {accessPending && <AccessPendingBanner employeeId={employee.id} name={personal.name} pending={accessPending} canRetry={canEdit.employment} />}
      {portalNotice && <PortalAccessBanner employeeId={employee.id} notice={portalNotice} portalUsersUrl={portalUsersUrl} />}
      {resigning && <ResignationBanner employeeId={employee.id} name={personal.name} status={employment.status} resignation={resigning} today={today} canEdit={canEdit.employment} />}
      <EmployeeTabs
        documentCount={submittedCount(documents)}
        details={
          <ProfileColumns
            main={<><PersonalInformation personal={personal} edit={edit("personal")} /><Employment employment={employment} employmentType={employee.contract.contractType} edit={edit("employment")} startDateTools={startDateTools} /><GovernmentIdsSection ids={employee.governmentIds} employeeId={employee.id} canReveal={canEdit.governmentIds} edit={edit("governmentIds", canEdit.governmentIds)} /><EmergencyContact contact={employee.emergencyContact} edit={edit("emergencyContact")} /></>}
            aside={<><DocumentsCard employeeId={employee.id} documents={documents} /><Contract contract={employee.contract} edit={edit("contract", canEdit.contract)} />{coe && <CoeHistory employeeId={employee.id} coes={coe.coes} canResend now={coe.now} />}</>}
          />
        }
        documents={<DocumentsTable employeeId={employee.id} employeeName={personal.name} documents={documents} canReplace={canEdit.documents} history={employee.documentHistory} />}
        history={<EmploymentHistory history={history} resignations={resignations} />}
        activity={<EmployeeActivity activity={activity} />}
        training={training}
      />
    </>
  );
}
