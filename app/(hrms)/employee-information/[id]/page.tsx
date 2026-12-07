import { Suspense } from "react";
import { notFound } from "next/navigation";
import { PAGE } from "@/components/hiring/parts";
import { EmployeeProfile } from "@/components/employees/employee-profile";
import { EmployeeError, employeesFor, type EmployeeDetail } from "@/lib/employees";
import { employeesForRequest } from "@/lib/portal/employees";
import { requireModule, staffWithModule } from "@/lib/portal/staff";
import { ProfileTrainingHistory } from "@/components/training/training-history";
import { trainingsForRequest } from "@/lib/portal/trainings";
import { TrainingError } from "@/lib/trainings";
import { AccessCutOffError } from "@/lib/employee-access-cutoff";
import { employeeAccessCutoffForRequest } from "@/lib/portal/employee-access-cutoff";
import type { PendingCutOff } from "@/lib/access-cutoff-read";
import { PortalNoticeError, type ActiveNotice } from "@/lib/portal-access-notice";
import { employeePortalNoticeForRequest } from "@/lib/portal/employee-portal-notice";
import { portalConfig } from "@/lib/portal/config";
import { ResignationError } from "@/lib/employee-resignation";
import { manilaDate } from "@/lib/employee-activation";
import { employeeResignationForRequest } from "@/lib/portal/employee-resignation";
import type { ResignationSummary } from "@/lib/resignation-terms";
import { CoeError, type employeeCoeFor } from "@/lib/employee-coe";
import { employeeCoeForRequest } from "@/lib/portal/employee-coe";
import { PreviousEmployeeError } from "@/lib/previous-employee";
import { previousEmployeeForRequest } from "@/lib/portal/previous-employee";
import type { RehireLinks } from "@/lib/employee-rehire-read";
import { HoldError } from "@/lib/retention/holds";
import { retentionErasureForRequest, retentionHoldsForRequest } from "@/lib/portal/retention";
import type { EraseOffer } from "@/lib/retention/erase";
import type { HoldSummary } from "@/lib/retention/holds-terms";
import { EmployeeSkeleton } from "./employee-skeleton";

async function Employee({ id }: { id: number }) {
  let employee: EmployeeDetail, history: Awaited<ReturnType<ReturnType<typeof employeesFor>["history"]>>, activity: Awaited<ReturnType<ReturnType<typeof employeesFor>["activity"]>>;
  try {
    const employees = await employeesForRequest();
    [employee, history, activity] = await Promise.all([employees.read(id), employees.history(id), employees.activity(id)]);
  } catch (error) {
    if (error instanceof EmployeeError && (error.reason === "not-found" || error.reason === "validation")) notFound();
    throw error;
  }
  // Training history is Training Module data: only Staff who hold that Module get the tab, and a failure there never hides the profile.
  let trainingHistory: Awaited<ReturnType<Awaited<ReturnType<typeof trainingsForRequest>>["history"]>> | null = null;
  if (await staffWithModule("Training")) {
    try {
      trainingHistory = await (await trainingsForRequest()).history(id);
    } catch (error) {
      if (!(error instanceof TrainingError)) throw error;
    }
  }
  // The resignation banner, chip and history. A failure here never hides the profile.
  let resignations: ResignationSummary[] = [];
  try {
    resignations = await (await employeeResignationForRequest()).list(id);
  } catch (error) {
    if (!(error instanceof ResignationError)) throw error;
  }
  // The access removal notice. A failure here never hides the profile.
  let accessPending: PendingCutOff | null = null;
  try {
    accessPending = await (await employeeAccessCutoffForRequest()).pending(id);
  } catch (error) {
    if (!(error instanceof AccessCutOffError)) throw error;
  }
  // The Portal's "access suspended" notice. A failure here never hides the profile.
  let portalNotice: ActiveNotice | null = null;
  try {
    portalNotice = await (await employeePortalNoticeForRequest()).active(id);
  } catch (error) {
    if (!(error instanceof PortalNoticeError)) throw error;
  }
  const portalUsersUrl = portalNotice ? `${portalConfig().portalUrl}/admin/users` : null;
  // The certificate of employment button and list. A failure here never hides the profile.
  let coe: { facts: Awaited<ReturnType<ReturnType<typeof employeeCoeFor>["dialog"]>>; coes: Awaited<ReturnType<ReturnType<typeof employeeCoeFor>["list"]>>; now: string } | null = null;
  try {
    const certificates = await employeeCoeForRequest();
    coe = { facts: await certificates.dialog(id), coes: await certificates.list(id), now: new Date().toISOString() };
  } catch (error) {
    if (!(error instanceof CoeError)) throw error;
  }
  // The link between a rehired person's records. A failure here never hides the profile.
  let rehire: RehireLinks | null = null;
  try {
    rehire = await (await previousEmployeeForRequest()).rehire(id);
  } catch (error) {
    if (!(error instanceof PreviousEmployeeError)) throw error;
  }
  // The retention hold badge and banner. A failure here never hides the profile.
  let hold: HoldSummary | null = null;
  try {
    hold = await (await retentionHoldsForRequest()).read("employee", String(id));
  } catch (error) {
    if (!(error instanceof HoldError)) throw error;
  }
  const erase: EraseOffer = await (await retentionErasureForRequest()).offer("employee", String(id)).catch(() => ({ ok: false, hint: "Not available right now." }));
  const training = trainingHistory ? <ProfileTrainingHistory history={trainingHistory} /> : undefined;
  return <EmployeeProfile employee={employee} history={history} activity={activity} training={training} resignations={resignations} accessPending={accessPending} portalNotice={portalNotice} portalUsersUrl={portalUsersUrl} coe={coe} rehire={rehire} hold={hold} erase={erase} today={manilaDate(new Date())} />;
}

export default async function Page({ params }: PageProps<"/employee-information/[id]">) {
  await requireModule("Employee Information");
  const { id } = await params;
  const employeeId = /^-?\d+$/.test(id) ? Number(id) : NaN;
  if (Number.isNaN(employeeId)) notFound();
  return (
    <div className={PAGE}>
      <Suspense fallback={<EmployeeSkeleton />}>
        <Employee id={employeeId} />
      </Suspense>
    </div>
  );
}
