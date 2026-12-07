import { Info } from "lucide-react";

export function AttendanceNote() {
  return (
    <p className="flex items-start gap-[8px] rounded-lg bg-[#f7f5fa] px-[12px] py-[10px] text-xs text-[#6e6680]" role="note">
      <Info className="mt-[1px] size-[14px] shrink-0" aria-hidden />
      <span>
        Employees are matched by Biometric ID, never by the name in the file. A new import for the same Employee and date replaces the earlier row.
        Attendance feeds Performance scores and is never shown as an attendance record to anyone else.
      </span>
    </p>
  );
}
