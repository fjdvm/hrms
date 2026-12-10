"use client";

import { AlertTriangle, MapPin, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { CalendarConflict, CalendarInterview } from "@/lib/applications";
import { conflictMessage, interviewPhase, interviewTime, type AgendaDay } from "@/lib/calendar-view";
import { cn } from "@/lib/utils";

const PHASE_CHIP = {
  upcoming: null,
  "needs-result": { label: "Needs result", className: "bg-amber-100 text-amber-800" },
  finished: { label: "Finished", className: "bg-zinc-100 text-zinc-600" },
} as const;

function AgendaRow({ interview, now, onOpen }: { interview: CalendarInterview; now: number; onOpen: (interview: CalendarInterview, anchor: DOMRect) => void }) {
  const phase = interviewPhase(interview, now);
  const chip = PHASE_CHIP[phase];
  const Icon = interview.type === "Online" ? Video : MapPin;
  const finished = phase === "finished";
  return (
    <li>
      <button type="button" aria-label={`${interview.applicantName}, ${interviewTime(interview.startsAt)}`}
        onClick={(event) => onOpen(interview, event.currentTarget.getBoundingClientRect())}
        className="flex w-full cursor-pointer items-start gap-[10px] rounded-lg px-[8px] py-[8px] text-left hover:bg-muted">
        <span className={cn("w-[64px] shrink-0 pt-[1px] text-xs font-medium", finished ? "text-zinc-400" : "text-zinc-700")}>{interviewTime(interview.startsAt)}</span>
        <span className="mt-[5px] size-[8px] shrink-0 rounded-full" style={{ background: finished ? "#a1a1aa" : interview.colour }} aria-hidden />
        <span className="flex min-w-0 flex-1 flex-col gap-[2px]">
          <span className={cn("truncate text-[13px] font-semibold", finished ? "text-zinc-500" : "text-zinc-900")}>{interview.applicantName}</span>
          <span className="flex min-w-0 items-center gap-[4px] text-xs text-muted-foreground">
            <Icon className="size-3 shrink-0" aria-label={interview.type} />
            <span className="truncate">{interview.jobPostingTitle} · {interview.interviewerName}</span>
          </span>
        </span>
        {chip && <span className={cn("shrink-0 rounded-full px-[8px] py-[2px] text-[11px] font-medium", chip.className)}>{chip.label}</span>}
      </button>
    </li>
  );
}

/**
 * The panel beside the grid: what needs a person first (double-bookings, results to record), then every Interview
 * in view as a list by day, so HR can read the week without hunting through the grid.
 */
export function CalendarAgenda({ groups, today, conflicts, interviews, now, onOpen, onReschedule, onRecord }: {
  groups: AgendaDay[]; today: string; conflicts: CalendarConflict[]; interviews: CalendarInterview[]; now: number;
  onOpen: (interview: CalendarInterview, anchor: DOMRect) => void; onReschedule: (interview: CalendarInterview) => void; onRecord: (interview: CalendarInterview) => void;
}) {
  const resultsDue = interviews.filter((interview) => interviewPhase(interview, now) === "needs-result");
  const needsAction = conflicts.length > 0 || resultsDue.length > 0;
  return (
    <aside aria-label="Agenda" className="flex min-w-0 flex-col gap-[16px] rounded-xl border bg-card p-[16px] lg:max-h-[calc(100vh-160px)] lg:overflow-y-auto">
      {needsAction && (
        <section aria-label="Needs action" className="flex flex-col gap-[8px]">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Needs action</h3>
          {conflicts.map((conflict) => {
            const target = interviews.find((i) => i.id === conflict.second.interviewId) ?? interviews.find((i) => i.id === conflict.first.interviewId);
            return (
              <div key={`${conflict.first.interviewId}-${conflict.second.interviewId}`} role="alert" className="flex flex-col gap-[8px] rounded-lg bg-red-50 p-[12px] text-[13px] text-red-700">
                <span className="flex gap-[8px]"><AlertTriangle className="mt-[2px] size-4 shrink-0" />{conflictMessage(conflict)}</span>
                {target && (
                  <Button type="button" variant="outline" onClick={() => onReschedule(target)} className="h-auto self-start rounded-lg bg-white px-[12px] py-[6px] text-[13px] font-medium text-zinc-900 shadow-none">
                    Reschedule {target.applicantName.split(" ")[0]}
                  </Button>
                )}
              </div>
            );
          })}
          {resultsDue.map((interview) => (
            <div key={interview.id} className="flex items-center gap-[10px] rounded-lg bg-amber-50 px-[12px] py-[10px] text-[13px] text-amber-900">
              <span className="min-w-0 flex-1 truncate">Result for <span className="font-semibold">{interview.applicantName}</span></span>
              <Button type="button" onClick={() => onRecord(interview)} className="h-auto shrink-0 rounded-lg px-[10px] py-[5px] text-xs shadow-none">Record result</Button>
            </div>
          ))}
        </section>
      )}
      <section aria-label="Interviews by day" className="flex flex-col gap-[12px]">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Schedule</h3>
        {groups.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">Nothing in view.</p>
        ) : groups.map((group) => (
          <div key={group.day} className="flex flex-col gap-[2px]">
            <span className={cn("px-[8px] text-xs font-semibold", group.day === today ? "text-primary" : "text-zinc-700")}>
              {group.day === today ? `Today · ${group.label}` : group.label}
            </span>
            <ul className="flex flex-col">
              {group.interviews.map((interview) => <AgendaRow key={interview.id} interview={interview} now={now} onOpen={onOpen} />)}
            </ul>
          </div>
        ))}
      </section>
    </aside>
  );
}
