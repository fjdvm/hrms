import { CalendarClock } from "lucide-react";
import type { RescheduleRequest } from "@/lib/reschedule-requests";

const when = new Intl.DateTimeFormat("en-PH", { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" });

/** Tells HR the Applicant asked to move their Interview, and when they would prefer. HR moves it with the usual Reschedule. */
export function RescheduleRequestNotice({ requests }: { requests: RescheduleRequest[] }) {
  if (requests.length === 0) return null;
  return (
    <div className="flex flex-col gap-[6px]">
      {requests.map((request) => (
        <div key={request.interviewId} role="status" className="flex items-start gap-[10px] rounded-xl border border-[#ddd6fe] bg-[#f5f3ff] px-[16px] py-[12px] text-sm text-[#4c1d95]">
          <CalendarClock className="mt-[2px] size-4 shrink-0" aria-hidden />
          <div>
            <p className="font-medium">The Applicant asked to move their interview to {when.format(request.preferredAt)}.</p>
            {request.note ? <p className="mt-[2px] break-words text-[#5b21b6]">&ldquo;{request.note}&rdquo;</p> : null}
            <p className="mt-[2px] text-xs text-[#6d28d9]">Use Reschedule on the interview below to move it.</p>
          </div>
        </div>
      ))}
    </div>
  );
}
