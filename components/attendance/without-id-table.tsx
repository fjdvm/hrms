import Link from "next/link";
import type { EmployeeWithoutBiometricId } from "@/lib/attendance-page";

const TH = "py-[6px] pr-3 text-left text-xs font-medium text-[#71717a]";
const TD = "py-[14px] pr-3 text-[13px] text-[#18181b]";

/** Working Employees with no Biometric ID yet, each linking to the record where HR saves one. */
export function WithoutIdTable({ employees, empty }: { employees: EmployeeWithoutBiometricId[]; empty: string }) {
  if (employees.length === 0) return <p className="rounded-lg bg-muted px-[14px] py-[18px] text-center text-[13px] font-medium text-zinc-500">{empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] border-collapse">
        <thead><tr><th className={TH}>Employee</th><th className={TH}>Employee ID</th><th className={TH}>Position</th></tr></thead>
        <tbody>
          {employees.map((employee) => (
            <tr key={employee.id} className="border-t border-[#f4f4f5]">
              <td className={TD}><Link href={`/employee-information/${employee.id}`} className="font-medium text-primary hover:underline">{employee.name}</Link></td>
              <td className={TD}>{employee.employeeNumber}</td>
              <td className={TD}>{employee.position}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
