import { PageHeader } from "@/components/hiring/parts";
import { Button } from "@/components/ui/button";
import { ImportAttendance } from "./import-dialog";

const BUTTON = "h-auto rounded-lg px-[16px] py-[9px] font-medium shadow-none";

/**
 * The title and the two header buttons. Import attendance opens the import dialog; Export payroll inputs is delivered by a later ticket, so until then
 * it is drawn disabled rather than doing nothing when pressed.
 */
export function AttendanceHeader() {
  return (
    <PageHeader title="Attendance" subtitle="Imports from the biometric scanner feed Performance scores and the payroll-inputs export.">
      <Button type="button" variant="outline" disabled title="Available soon" className={`${BUTTON} border-[#e4e4e7]`}>Export payroll inputs</Button>
      <ImportAttendance />
    </PageHeader>
  );
}
