import Link from "next/link";
import { ClipboardCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BackLink, ProfileColumns } from "@/components/hiring/parts";
import { initialsOf } from "@/lib/hiring-mock";
import type { EmployeeAudit, EmployeeDetail, EmployeeHistory } from "@/lib/employees";
import { initialValues } from "@/lib/employee-edit-form";
import { ChangeStartDate } from "./change-start-date";
import { EditSectionButton } from "./edit-section";
import { StartDateHistory } from "./start-date-history";
import { EmployeeActivity, EmploymentHistory } from "./employee-timeline";
import { ONBOARDING_ROW_URL, headerSubtitle, submittedCount } from "@/lib/employee-view";
import { EmployeeTabs } from "./employee-tabs";
import { DocumentsTable } from "./employee-documents";
import { STATUS_BADGE } from "@/lib/employee-list-view";
import { Contract, DocumentsCard, EmergencyContact, Employment, GovernmentIdsSection, PersonalInformation } from "./employee-sections";

export function EmployeeProfile({ employee, history, activity, training }: { employee: EmployeeDetail; history: EmployeeHistory[]; activity: EmployeeAudit[]; training?: React.ReactNode }) {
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
          </div>
          <p className="col-span-2 text-[13px] leading-[18px] text-[#6e6680] sm:col-auto sm:text-sm sm:leading-5">{headerSubtitle(employee)}</p>
        </div>
        <Button asChild variant="outline" className="col-span-2 h-auto w-full rounded-lg border-[#e6e1ee] px-[14px] py-[9px] shadow-none sm:col-auto sm:w-auto">
          <Link href={ONBOARDING_ROW_URL(employee.id)}><ClipboardCheck /> View onboarding</Link>
        </Button>
        <EditSectionButton primary className="col-span-2 w-full sm:col-auto sm:w-auto" label="Edit details" employeeId={employee.id} section="personal" initial={initialValues("personal", employee)} />
      </div>
      <EmployeeTabs
        documentCount={submittedCount(documents)}
        details={
          <ProfileColumns
            main={<><PersonalInformation personal={personal} edit={edit("personal")} /><Employment employment={employment} employmentType={employee.contract.contractType} edit={edit("employment")} startDateTools={startDateTools} /><GovernmentIdsSection ids={employee.governmentIds} employeeId={employee.id} canReveal={canEdit.governmentIds} edit={edit("governmentIds", canEdit.governmentIds)} /><EmergencyContact contact={employee.emergencyContact} edit={edit("emergencyContact")} /></>}
            aside={<><DocumentsCard employeeId={employee.id} documents={documents} /><Contract contract={employee.contract} edit={edit("contract", canEdit.contract)} /></>}
          />
        }
        documents={<DocumentsTable employeeId={employee.id} employeeName={personal.name} documents={documents} canReplace={canEdit.documents} history={employee.documentHistory} />}
        history={<EmploymentHistory history={history} />}
        activity={<EmployeeActivity activity={activity} />}
        training={training}
      />
    </>
  );
}
