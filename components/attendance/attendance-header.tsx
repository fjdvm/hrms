import { PageHeader } from "@/components/hiring/parts";
import { ExportPayrollInputs } from "./export-dialog";
import { ImportAttendance } from "./import-dialog";

/**
 * The title and the two header buttons: Export payroll inputs and Import attendance each open their own dialog.
 */
export function AttendanceHeader() {
  return (
    <PageHeader title="Attendance" subtitle="Imports from the biometric scanner feed Performance scores and the payroll-inputs export.">
      <ExportPayrollInputs />
      <ImportAttendance />
    </PageHeader>
  );
}
