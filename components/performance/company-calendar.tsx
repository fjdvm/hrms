"use client";

import { useTrackedTransition } from "@/hooks/use-loading-bar";
import { useState } from "react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Card } from "@/components/ui/card";
import { InfoNote } from "@/components/hiring/parts";
import { removeNonWorkingDate } from "@/app/(hrms)/performance/actions";
import { seededNote } from "@/lib/company-calendar-view";
import { dateLabel } from "@/lib/performance-period-form";
import type { CalendarEntry, Period } from "@/lib/performance-periods";
import { CalendarTable } from "./company-calendar-table";
import { FilterBar } from "./filter-bar";
import { NonWorkingDateDialog } from "./non-working-date-dialog";

const TABS = ["All", "Holidays", "Closures", "Other"] as const;
type Tab = (typeof TABS)[number];
const SUMMARY_TEXT = "A date applies to every Evaluation period it falls in. Holidays and closures are not counted as scheduled days, so nobody is marked absent. Excused days are entered per Employee. Special working days are listed but still count as scheduled days.";

/** The tab's name for a type of date: every date is under All and under the tab of its own type. */
const TAB_OF: Record<CalendarEntry["type"], Tab> = { Holiday: "Holidays", Closure: "Closures", Other: "Other" };

/** The dates a tab shows: Holidays, Closures and Other are those types; All is everything. */
export const inTab = (entry: Pick<CalendarEntry, "type">, tab: Tab) => tab === "All" || TAB_OF[entry.type] === tab;

/** The dates a search finds, by name, notes, type or the date as written ("Mon 30 Nov 2026"), ignoring case. */
export function matchesSearch(entry: Pick<CalendarEntry, "date" | "name" | "type" | "notes">, search: string) {
  const needle = search.trim().toLowerCase();
  return needle === "" || [entry.name, entry.notes ?? "", entry.type, dateLabel(entry.date), entry.date].some((text) => text.toLowerCase().includes(needle));
}

/**
 * The company calendar: every non-working date with tabs All, Holidays, Closures and Other (each with its count) and a search, each date editable or removable.
 * One table on a desktop; below `sm` the same table is drawn as one card of date rows (date and source with the status on the right, then the name, then the type, periods and who it applies to).
 * A date applies to every Evaluation period it falls in; a submitted evaluation keeps the days it was submitted with.
 */
export function CompanyCalendar({ entries, periods, today }: { entries: CalendarEntry[]; periods: Period[]; today: string }) {
  const [tab, setTab] = useState<Tab>("All");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<CalendarEntry | null>(null);
  const [removing, setRemoving] = useState<CalendarEntry | null>(null);
  const [pending, start] = useTrackedTransition();
  const year = today.slice(0, 4);
  const thisYear = entries.filter((entry) => entry.date.startsWith(year)).length;
  const counts: Record<Tab, number> = { All: entries.length, Holidays: entries.filter((e) => e.type === "Holiday").length, Closures: entries.filter((e) => e.type === "Closure").length, Other: entries.filter((e) => e.type === "Other").length };
  const shown = entries.filter((entry) => inTab(entry, tab) && matchesSearch(entry, search));
  const note = seededNote(entries);

  const confirmRemove = () => {
    const entry = removing;
    if (!entry) return;
    start(async () => {
      const result = await removeNonWorkingDate(entry.id);
      if (result.ok) toast.success(`${entry.name} removed`);
      else toast.error(result.error);
      setRemoving(null);
    });
  };

  return (
    <>
      <Card className="flex flex-wrap items-center gap-lg rounded-xl p-[20px] shadow-none">
        <div className="flex w-[300px] max-w-full flex-col gap-[6px] max-sm:w-full">
          <p className="text-sm text-muted-foreground">Non-working dates · {year}</p>
          <p className="flex items-baseline gap-[8px]">
            <span className="text-[28px] font-bold leading-none text-foreground" data-testid="year-count">{thisYear}</span>
            <span className="text-sm text-muted-foreground">{thisYear === 1 ? "date this year" : "dates this year"}</span>
          </p>
          <div aria-hidden className="mt-[6px] h-[6px] w-full rounded-full bg-[#5b2a86]" />
        </div>
        <p className="min-w-[240px] flex-1 text-xs text-muted-foreground sm:border-l sm:border-[#e6e1ee] sm:pl-lg max-sm:min-w-0">{SUMMARY_TEXT}</p>
      </Card>

      <FilterBar label="Type" tabs={TABS} active={tab} counts={counts} onChange={setTab} searchLabel="Search dates" search={search} onSearch={setSearch} placeholder="Search dates" />

      <Card className="flex flex-col gap-[14px] overflow-auto rounded-xl p-[20px] shadow-none max-sm:gap-[16px] max-sm:overflow-visible max-sm:border-0 max-sm:bg-transparent max-sm:p-0">
        {shown.length === 0 ? (
          <p className="p-xl text-center text-muted-foreground">
            {search.trim() ? "No dates match your search." : entries.length === 0 ? "No non-working dates yet. Add a holiday or closure." : tab === "Other" ? "No other dates yet." : `No ${tab.toLowerCase()} yet.`}
          </p>
        ) : (
          <CalendarTable entries={shown} periods={periods} today={today} onEdit={setEditing} onRemove={setRemoving} />
        )}
        <InfoNote>A date that falls in a submitted evaluation doesn’t change that evaluation. Dates can be edited or removed until then.</InfoNote>
        {note && <InfoNote>{note}</InfoNote>}
      </Card>

      {editing && <NonWorkingDateDialog key={editing.id} entry={editing} entries={entries} periods={periods} open onOpenChange={(open) => { if (!open) setEditing(null); }} />}

      <AlertDialog open={removing !== null} onOpenChange={(open) => { if (!open && !pending) setRemoving(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {removing?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              {removing ? `${dateLabel(removing.date)} will be counted as a scheduled day again for Employees who work that day. Evaluations already submitted keep the days they were submitted with.` : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Keep date</AlertDialogCancel>
            <AlertDialogAction disabled={pending} onClick={(event) => { event.preventDefault(); confirmRemove(); }}>Remove date</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
