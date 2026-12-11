import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Card } from "@/components/ui/card";
import { PAGE } from "@/components/hiring/parts";
import { AttendanceBodySkeleton } from "@/components/attendance/attendance-skeleton";
import { AttendanceHeader } from "@/components/attendance/attendance-header";
import { AttendanceStats } from "@/components/attendance/attendance-stats";
import { AttendanceTables } from "@/components/attendance/attendance-tables";
import { tabFromParam, type AttendanceTab } from "@/components/attendance/attendance-tab";
import { ATTENDANCE_MODULE, AttendanceReadError } from "@/lib/attendance-page";
import { attendanceForRequest } from "@/lib/portal/attendance";
import { requireModule } from "@/lib/portal/staff";

/** Everything that waits for the database sits here, behind the Suspense skeleton; the title and buttons are already on screen. */
async function Body({ tab }: { tab: AttendanceTab }) {
  let overview: Awaited<ReturnType<Awaited<ReturnType<typeof attendanceForRequest>>["overview"]>>;
  try {
    overview = await (await attendanceForRequest()).overview();
  } catch (error) {
    if (!(error instanceof AttendanceReadError)) throw error;
    return (
      <Card className="rounded-xl shadow-none">
        <p role="alert" className="p-xl text-center text-destructive">Attendance could not be loaded. Please try again in a moment.</p>
      </Card>
    );
  }
  return (
    <>
      <AttendanceStats overview={overview} />
      <AttendanceTables tab={tab} imports={overview.imports} without={overview.without} withoutCount={Math.max(overview.working - overview.withBiometricId, 0)} />
    </>
  );
}

/** Attendance is hidden for now: the page answers 404 and the sidebar leaves it out. The import still runs from Performance. */
const HIDDEN: boolean = true;

export default async function Page({ searchParams }: PageProps<"/attendance">) {
  if (HIDDEN) notFound();
  await requireModule(ATTENDANCE_MODULE);
  const { tab } = await searchParams;
  return (
    <div className={PAGE}>
      <AttendanceHeader />
      <Suspense fallback={<AttendanceBodySkeleton />}>
        <Body tab={tabFromParam(Array.isArray(tab) ? tab[0] : tab)} />
      </Suspense>
    </div>
  );
}
