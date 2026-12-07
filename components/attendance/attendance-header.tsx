import { PageHeader } from "@/components/hiring/parts";
import { Button } from "@/components/ui/button";

const BUTTON = "h-auto rounded-lg px-[16px] py-[9px] font-medium shadow-none";

/**
 * The title and the two header buttons. Both open dialogs that later tickets deliver (Import attendance, Export payroll inputs), so until then
 * they are drawn disabled rather than doing nothing when pressed.
 */
export function AttendanceHeader() {
  return (
    <PageHeader title="Attendance" subtitle="Imports from the biometric scanner feed Performance scores and the payroll-inputs export.">
      <Button type="button" variant="outline" disabled title="Available soon" className={`${BUTTON} border-[#e4e4e7]`}>Export payroll inputs</Button>
      <Button type="button" disabled title="Available soon" className={BUTTON}>Import attendance</Button>
    </PageHeader>
  );
}
