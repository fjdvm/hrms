"use client";

import { useEffect, useMemo, useOptimistic, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import timeGridPlugin from "@fullcalendar/timegrid";
import type { DayHeaderContentArg, EventContentArg } from "@fullcalendar/core";
import { AlertTriangle, CalendarX, ChevronLeft, ChevronRight, Clock, Link2, MapPin, User, Video, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SelectItem } from "@/components/ui/select";
import { ClearFilters, CONTROL, CONTROL_OFF, FilterChip, FilterSelect, SearchBox, SegmentedLinks } from "@/components/shared/filter-controls";
import { CalendarAgenda } from "@/components/hiring/calendar-agenda";
import { CalendarSummary } from "@/components/hiring/calendar-summary";
import { RecordResultDialog, useStarted } from "@/components/hiring/interview-result";
import { ScheduleInterview } from "@/components/hiring/schedule-interview";
import type { ApplicationInterview, CalendarConflict, CalendarInterview } from "@/lib/applications";
import {
  agendaGroups, calendarEvents, calendarHref, calendarNow, filterInterviews, hasCalendarFilters, interviewPhase, interviewRange, interviewTime, shiftCalendar,
  type CalendarEvent, type CalendarMode, type CalendarPhase, type CalendarState,
} from "@/lib/calendar-view";
import type { Interviewer } from "@/lib/interviewers";
import { manilaToday } from "@/lib/interview-form";
import { applyToCalendar, type InterviewPatch } from "@/lib/interview-optimistic";
import { useOptimisticNav } from "@/hooks/use-optimistic-nav";
import { cn } from "@/lib/utils";

const VIEWS: Record<CalendarMode, string> = { day: "timeGridDay", week: "timeGridWeek", month: "dayGridMonth" };
const EVERYONE = "everyone";
const ALL_JOBS = "all";
const DAY = new Intl.DateTimeFormat("en-PH", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Manila" });
const FINISHED = "#71717a";
const PHASE_LABELS: Record<CalendarPhase, string> = { upcoming: "Upcoming", "needs-result": "Needs result", finished: "Finished" };

export type CalendarJob = { id: string; title: string };

const rescheduleTarget = (i: CalendarInterview): ApplicationInterview => ({
  id: i.id, startsAt: i.startsAt, endsAt: i.endsAt, type: i.type, interviewerName: i.interviewerName, location: i.location,
  interviewerId: i.interviewerId, meetingLink: i.meetingLink, mapLink: i.mapLink, province: i.province, city: i.city, address: i.address,
  privateNotes: null, score: null, result: null, resultEmailAt: null,
});

function Eyebrow({ href, children, label }: { href: string; children: React.ReactNode; label: string }) {
  return <Link href={href} aria-label={label} className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-input bg-card text-zinc-700 hover:bg-muted">{children}</Link>;
}

function EventBody({ arg }: { arg: EventContentArg }) {
  const { interview, conflicted } = arg.event.extendedProps as CalendarEvent["extendedProps"];
  const finished = interview.status !== "Scheduled";
  const colour = finished ? FINISHED : interview.colour;
  const Icon = interview.type === "Online" ? Video : MapPin;
  const month = arg.view.type === "dayGridMonth";
  return (
    <div
      className={cn("flex h-full min-w-0 flex-col gap-[1px] overflow-hidden rounded-md border-l-[3px] px-[8px] py-[4px] text-left text-xs", conflicted && "outline-dashed outline-[1.5px] -outline-offset-1 outline-red-600")}
      style={{ borderColor: colour, background: `color-mix(in srgb, ${colour} ${finished ? 10 : 16}%, white)`, color: finished ? "#52525b" : `color-mix(in srgb, ${colour} 70%, black)` }}
    >
      <span className="flex min-w-0 items-center gap-[4px] font-semibold">
        {conflicted && <AlertTriangle aria-label="Double-booked" className="size-3 shrink-0 text-red-600" />}
        <span className="truncate">{interview.applicantName}</span>
      </span>
      <span className="flex min-w-0 items-center gap-[4px] opacity-90">
        <Icon aria-label={interview.type} className="size-3 shrink-0" />
        <span className="truncate">{interviewTime(interview.startsAt)}{finished && ` · ${interview.status}`}</span>
      </span>
      {!month && !finished && <span className="truncate opacity-80">{interview.jobPostingTitle}</span>}
    </div>
  );
}

function DayHeader({ arg }: { arg: DayHeaderContentArg }) {
  if (arg.view.type === "dayGridMonth") return <span>{arg.text}</span>;
  const weekday = arg.date.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" }).toUpperCase();
  return (
    <span className="flex flex-col items-center gap-[4px] py-[8px]">
      <span className="text-[11px] font-medium text-zinc-500">{weekday}</span>
      <span className={cn("flex size-[28px] items-center justify-center rounded-full text-sm font-semibold", arg.isToday ? "bg-primary text-primary-foreground" : "text-zinc-900")}>{arg.date.getUTCDate()}</span>
    </span>
  );
}

function Popup({ interview, anchor, onClose, onReschedule, onRecord }: { interview: CalendarInterview; anchor: DOMRect; onClose: () => void; onReschedule: () => void; onRecord: () => void }) {
  const started = useStarted(interview.startsAt);
  const finished = interview.status !== "Scheduled";
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const away = (event: PointerEvent) => { if (!ref.current?.contains(event.target as Node)) onClose(); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", escape); };
  }, [onClose]);
  const width = 300;
  const left = Math.max(8, Math.min(anchor.right + 8 > window.innerWidth - width - 8 ? anchor.left - width - 8 : anchor.right + 8, window.innerWidth - width - 8));
  const top = Math.max(8, Math.min(anchor.top, window.innerHeight - 340));
  const line = "flex items-start gap-[10px] text-[13px] text-zinc-800 [&_svg]:mt-[2px] [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-zinc-500";
  const TypeIcon = interview.type === "Online" ? Video : MapPin;
  return (
    <div ref={ref} role="dialog" aria-label={`${interview.applicantName}, interview`} style={{ left, top, width }} className="fixed z-50 flex flex-col gap-[12px] rounded-xl border bg-white p-[16px] shadow-[0_8px_24px_rgba(0,0,0,0.14)]">
      <div className="flex items-start gap-[8px]">
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-[15px] font-semibold text-zinc-900">{interview.applicantName}</span>
          <span className="truncate text-xs text-zinc-500">{interview.jobPostingTitle} · interview</span>
        </div>
        <button type="button" aria-label="Close" onClick={onClose} className="text-zinc-500 hover:text-foreground"><X className="size-4" /></button>
      </div>
      <div className="flex flex-col gap-[8px]">
        <p className={line}><Clock />{DAY.format(interview.startsAt)} · {interviewRange(interview.startsAt, interview.endsAt)}</p>
        <p className={line}><TypeIcon />{interview.type}{finished && ` · ${interview.status}`}</p>
        {interview.type === "Online" && interview.meetingLink && (
          <p className={line}><Link2 /><a href={interview.meetingLink} target="_blank" rel="noopener noreferrer" className="min-w-0 break-all text-primary hover:underline">{interview.meetingLink.replace(/^https?:\/\//, "")}</a></p>
        )}
        {interview.type === "In person" && (
          <p className={line}><MapPin /><span className="min-w-0">{interview.place}
            {interview.mapLink && <> · <a href={interview.mapLink} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">View map</a></>}</span></p>
        )}
        <p className={line}><User />{interview.interviewerName} (interviewer)</p>
      </div>
      <div className="flex flex-col gap-[8px]">
        <div className="flex gap-[8px]">
          <Button variant="outline" asChild className="h-auto flex-1 rounded-lg px-[12px] py-[8px] shadow-none"><Link href={`/applicants/${interview.applicationId}`}>Open profile</Link></Button>
          {!finished && <Button type="button" variant="outline" onClick={onReschedule} className="h-auto flex-1 rounded-lg px-[12px] py-[8px] shadow-none">Reschedule</Button>}
        </div>
        {!finished && (
          <Button type="button" disabled={!started} onClick={onRecord} title={started ? undefined : "You can record the result once the interview starts."} className="h-auto rounded-lg px-[12px] py-[8px] shadow-none">Record result</Button>
        )}
      </div>
    </div>
  );
}

type ClientFilters = Pick<CalendarState, "q" | "type" | "status">;
const UNIT: Record<CalendarMode, string> = { day: "day", week: "week", month: "month" };

/**
 * The Interviews Calendar: summary figures, a two-row toolbar (navigation, then filters in the CRMS and IMS style),
 * the FullCalendar grid beside an agenda that lists what needs action first, and the Interview pop-up.
 * Search, type and status filter the Interviews already loaded, in the browser; interviewer and job ask the server.
 */
export function InterviewsCalendar({ state, title, interviews: serverInterviews, conflicts, interviewers, jobs, summary }: {
  state: CalendarState; title: string; interviews: CalendarInterview[]; conflicts: CalendarConflict[]; interviewers: Interviewer[]; jobs: CalendarJob[];
  summary?: { today: number; thisWeek: number; toSchedule: number };
}) {
  const router = useRouter();
  // A move or a result shows on the grid the moment HR saves; a refused save rolls it back.
  const [interviews, apply] = useOptimistic<CalendarInterview[], InterviewPatch>(serverInterviews, applyToCalendar);
  const [selected, setSelected] = useState<{ interview: CalendarInterview; anchor: DOMRect }>();
  const [rescheduling, setRescheduling] = useState<CalendarInterview>();
  const [recording, setRecording] = useState<CalendarInterview>();
  const [filters, setFilters] = useState<ClientFilters>({ q: state.q, type: state.type, status: state.status });
  const [now] = useState(() => Date.now());
  const [today] = useState(() => manilaToday());
  const full: CalendarState = { ...state, ...filters };
  const shown = useMemo(() => filterInterviews(interviews, filters, now), [interviews, filters, now]);
  const events = useMemo(() => calendarEvents(shown, conflicts), [shown, conflicts]);
  const groups = useMemo(() => agendaGroups(shown), [shown]);
  const nav = useOptimisticNav(state.mode);
  const go = (patch: Partial<CalendarState>) => router.push(calendarHref({ ...full, ...patch }));
  // The browser-side filters only rewrite the address, so a reload or a shared link keeps them; nothing is fetched.
  const filter = (patch: ClientFilters) => {
    const next = { ...filters, ...patch };
    setFilters(next);
    window.history.replaceState(null, "", calendarHref({ ...state, ...next }));
  };
  const clear = () => {
    setFilters({});
    if (state.interviewerId || state.jobPostingId) router.push(calendarHref({ mode: state.mode, date: state.date }));
    else window.history.replaceState(null, "", calendarHref({ mode: state.mode, date: state.date }));
  };
  const modes: [CalendarMode, string][] = [["day", "Day"], ["week", "Week"], ["month", "Month"]];
  const needsResult = interviews.filter((interview) => interviewPhase(interview, now) === "needs-result").length;
  const filtered = hasCalendarFilters(full);
  const open = (interview: CalendarInterview, anchor: DOMRect) => setSelected({ interview, anchor });

  return (
    <div className="flex flex-col gap-[16px]">
      {summary && (
        <CalendarSummary today={summary.today} thisWeek={summary.thisWeek} toSchedule={summary.toSchedule} needsResult={needsResult}
          conflicts={conflicts.length} onNeedsResult={() => filter({ status: filters.status === "needs-result" ? undefined : "needs-result" })} />
      )}
      <div className="flex flex-col gap-[12px] rounded-xl border border-border bg-card px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <Eyebrow href={calendarHref({ ...full, date: shiftCalendar(state, -1) })} label="Back"><ChevronLeft className="size-4" /></Eyebrow>
          <Eyebrow href={calendarHref({ ...full, date: shiftCalendar(state, 1) })} label="Next"><ChevronRight className="size-4" /></Eyebrow>
          <Link href={calendarHref({ ...full, date: today })} className={cn(CONTROL, CONTROL_OFF, "font-medium")}>Today</Link>
          <h2 className="ml-1 text-[17px] font-semibold text-zinc-900">{title}</h2>
          <div className="flex-1" />
          <SegmentedLinks label="Calendar view" current={nav.shown} segments={modes.map(([mode, label]) => {
            const href = calendarHref({ ...full, mode });
            return { key: mode, label, href, onClick: nav.go(mode, href) };
          })} />
        </div>
        <div role="search" aria-label="Filter interviews" className="flex flex-wrap items-center gap-2 border-t border-border-subtle pt-[12px]">
          <SearchBox label="Search interviews" placeholder="Applicant, job or interviewer" value={filters.q ?? ""} onChange={(q) => filter({ q: q || undefined })} />
          <FilterSelect label="Interviewer" value={state.interviewerId ?? EVERYONE} anyValue={EVERYONE} onChange={(value) => go({ interviewerId: value === EVERYONE ? undefined : value })}>
            <SelectItem value={EVERYONE}>Everyone</SelectItem>
            {interviewers.map((person) => (
              <SelectItem key={person.id} value={person.id}>
                <span className="flex items-center gap-[8px]"><span className="size-[10px] shrink-0 rounded-full" style={{ background: person.colour }} aria-hidden />{person.name}</span>
              </SelectItem>
            ))}
          </FilterSelect>
          <FilterSelect label="Job" value={state.jobPostingId ?? ALL_JOBS} anyValue={ALL_JOBS} onChange={(value) => go({ jobPostingId: value === ALL_JOBS ? undefined : value })}>
            <SelectItem value={ALL_JOBS}>All posted jobs</SelectItem>
            {jobs.map((job) => <SelectItem key={job.id} value={job.id}>{job.title}</SelectItem>)}
          </FilterSelect>
          <span className="mx-1 h-6 w-px bg-border" aria-hidden />
          <div role="group" aria-label="Interview type" className="flex shrink-0 items-center gap-2">
            <FilterChip pressed={filters.type === "online"} onClick={() => filter({ type: filters.type === "online" ? undefined : "online" })}><Video className="size-3.5" />Online</FilterChip>
            <FilterChip pressed={filters.type === "in-person"} onClick={() => filter({ type: filters.type === "in-person" ? undefined : "in-person" })}><MapPin className="size-3.5" />In person</FilterChip>
          </div>
          <span className="mx-1 h-6 w-px bg-border" aria-hidden />
          <div role="group" aria-label="Interview status" className="flex shrink-0 items-center gap-2">
            {(Object.keys(PHASE_LABELS) as CalendarPhase[]).map((phase) => (
              <FilterChip key={phase} pressed={filters.status === phase} onClick={() => filter({ status: filters.status === phase ? undefined : phase })}>{PHASE_LABELS[phase]}</FilterChip>
            ))}
          </div>
          {filtered && <ClearFilters onClick={clear} />}
        </div>
      </div>
      <div className="grid items-start gap-[16px] lg:grid-cols-[minmax(0,1fr)_320px]">
      {shown.length === 0 ? (
        <div className="flex flex-col items-center gap-[12px] rounded-xl border bg-card px-[24px] py-[56px] text-center">
          <span className="flex size-11 items-center justify-center rounded-full bg-accent text-primary"><CalendarX className="size-5" /></span>
          <p className="text-[15px] font-semibold text-zinc-900">{filtered ? "No interviews match these filters" : `No interviews this ${UNIT[state.mode]}`}</p>
          <p className="max-w-[420px] text-sm text-muted-foreground">
            {filtered ? "Try another interviewer, job or status, or clear the filters." : "Book interviews from a job's To schedule list, or look at the next one."}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {filtered ? <Button type="button" variant="outline" onClick={clear} className="h-9 rounded-lg shadow-none">Clear filters</Button> : (
              <>
                <Link href="/interviews" className={cn(CONTROL, "border-primary bg-primary font-medium text-primary-foreground")}>
                  Go to To schedule{summary && summary.toSchedule > 0 ? ` (${summary.toSchedule})` : ""}
                </Link>
                <Link href={calendarHref({ ...full, date: shiftCalendar(state, 1) })} className={cn(CONTROL, CONTROL_OFF, "font-medium")}>Next {UNIT[state.mode]}</Link>
              </>
            )}
          </div>
        </div>
      ) : (
      <div aria-busy={nav.pending} className={cn("hrms-calendar min-w-0 overflow-hidden rounded-xl border bg-white transition-opacity", nav.pending && "opacity-60")}>
        <FullCalendar
          key={`${state.mode}-${state.date}`}
          plugins={[dayGridPlugin, timeGridPlugin]}
          initialView={VIEWS[state.mode]}
          initialDate={state.date}
          headerToolbar={false}
          timeZone="UTC"
          now={calendarNow}
          hiddenDays={[0, 6]}
          allDaySlot={false}
          slotMinTime="08:00:00"
          slotMaxTime="17:00:00"
          slotDuration="00:30:00"
          slotLabelInterval="01:00"
          slotLabelFormat={{ hour: "numeric", hour12: true, omitZeroMinute: true, meridiem: "short" }}
          expandRows
          height="auto"
          firstDay={1}
          fixedWeekCount={false}
          dayMaxEvents={3}
          displayEventTime={false}
          events={events}
          eventContent={(arg) => <EventBody arg={arg} />}
          dayHeaderContent={(arg) => <DayHeader arg={arg} />}
          eventClick={({ event, el, jsEvent }) => {
            jsEvent.preventDefault();
            setSelected({ interview: (event.extendedProps as CalendarEvent["extendedProps"]).interview, anchor: el.getBoundingClientRect() });
          }}
          navLinks={false}
          selectable={false}
          editable={false}
        />
      </div>
      )}
      <CalendarAgenda groups={groups} today={today} conflicts={conflicts} interviews={interviews} now={now}
        onOpen={open} onReschedule={setRescheduling} onRecord={setRecording} />
      </div>
      <p className="rounded-lg bg-muted px-[12px] py-[10px] text-xs text-muted-foreground">Click an interview on the grid or in the agenda to see its details. Dashed red outlines mean the interviewer is double-booked.</p>
      {selected && !rescheduling && !recording && (
        <Popup interview={selected.interview} anchor={selected.anchor} onClose={() => setSelected(undefined)}
          onReschedule={() => setRescheduling(selected.interview)} onRecord={() => setRecording(selected.interview)} />
      )}
      {rescheduling && (
        <ScheduleInterview
          label="Reschedule" stage="Interview" applicationId={rescheduling.applicationId} applicantName={rescheduling.applicantName}
          applicantEmail={rescheduling.applicantEmail} jobTitle={rescheduling.jobPostingTitle} location={rescheduling.jobLocation}
          interviewers={interviewers} interview={rescheduleTarget(rescheduling)} onOptimistic={apply}
          controlled={{ open: true, onOpenChange: (open) => { if (!open) { setRescheduling(undefined); setSelected(undefined); } } }}
        />
      )}
      {recording && (
        <RecordResultDialog
          applicationId={recording.applicationId} interviewId={recording.id} applicantName={recording.applicantName}
          subtitle={`${recording.applicantName} · ${recording.jobPostingTitle} · ${DAY.format(recording.startsAt)}, ${recording.type.toLowerCase()} with ${recording.interviewerName}`}
          onOptimistic={apply} onClose={() => { setRecording(undefined); setSelected(undefined); }}
        />
      )}
    </div>
  );
}
