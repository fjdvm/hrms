"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CELL, HEAD } from "@/components/hiring/parts";
import { STILL_SCHEDULED, calendarSourceLine, calendarTypeText, isSpecialWorking } from "@/lib/company-calendar-view";
import { dateLabel, periodsHolding } from "@/lib/performance-period-form";
import type { CalendarEntry, Period } from "@/lib/performance-periods";
import { cn } from "@/lib/utils";

/** On a phone a cell of the meta line (type, periods, who it applies to) runs on after the one before, ending in a dot except the last, as in the mobile frame. */
const META = "max-sm:w-auto max-sm:p-0 max-sm:text-xs max-sm:text-muted-foreground";
const DOT = "max-sm:after:ml-[6px] max-sm:after:content-['·']";

/**
 * The Company calendar's dates. A table from `sm` up. Below it the same table is drawn as one card of date rows, with no second copy of the text: each row
 * is date and where it came from with the status on the right, then the name, then "type · periods · who it applies to", then Edit and Remove.
 * The roles are set outright so the table stays a table to a screen reader when the phone layout changes how it is displayed.
 */
export function CalendarTable({ entries, periods, today, onEdit, onRemove }: {
  entries: CalendarEntry[]; periods: Period[]; today: string; onEdit: (entry: CalendarEntry) => void; onRemove: (entry: CalendarEntry) => void;
}) {
  return (
    <div className="max-sm:rounded-xl max-sm:border max-sm:bg-card max-sm:px-[20px] max-sm:py-[6px]">
      <Table role="table" className="max-sm:block max-sm:min-w-0 max-sm:whitespace-normal sm:min-w-[1000px] sm:table-fixed">
        <TableHeader role="rowgroup" className="max-sm:hidden">
          <TableRow role="row" className="border-border-subtle hover:bg-transparent">
            <TableHead role="columnheader" className={`${HEAD} w-[210px]`}>Date</TableHead>
            <TableHead role="columnheader" className={`${HEAD} w-[190px]`}>Name</TableHead>
            <TableHead role="columnheader" className={`${HEAD} w-[220px]`}>Type</TableHead>
            <TableHead role="columnheader" className={`${HEAD} w-[90px]`}>Applies to</TableHead>
            <TableHead role="columnheader" className={`${HEAD} w-[150px]`}>Periods</TableHead>
            <TableHead role="columnheader" className={`${HEAD} w-[100px]`}>Status</TableHead>
            <TableHead role="columnheader" className={HEAD}><span className="sr-only">Actions</span></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody role="rowgroup" className="max-sm:block">
          {entries.map((entry) => {
            const holding = periodsHolding(entry.date, periods);
            const upcoming = entry.date >= today;
            return (
              <TableRow key={entry.id} role="row" className="border-border-subtle max-sm:flex max-sm:flex-wrap max-sm:items-start max-sm:gap-x-[6px] max-sm:border-b max-sm:py-[14px] max-sm:last:border-0">
                <TableCell role="cell" className={cn(CELL, "max-sm:order-1 max-sm:min-w-0 max-sm:flex-1 max-sm:p-0")}>
                  <div className="flex flex-col gap-[2px]">
                    <span className="text-sm font-medium text-primary">{dateLabel(entry.date)}</span>
                    <span className="text-xs text-muted-foreground">{calendarSourceLine(entry)}</span>
                  </div>
                </TableCell>
                <TableCell role="cell" className={cn(CELL, "whitespace-normal max-sm:order-3 max-sm:basis-full max-sm:p-0 max-sm:pt-[8px]")}>
                  <div className="flex flex-col gap-[2px]">
                    <span>{entry.name}</span>
                    {entry.notes && <span className="text-xs text-muted-foreground">{entry.notes}</span>}
                    {isSpecialWorking(entry) && <span className="text-xs text-muted-foreground">{STILL_SCHEDULED}</span>}
                  </div>
                </TableCell>
                <TableCell role="cell" className={cn(CELL, META, DOT, "max-sm:order-4 max-sm:pt-[4px]")}>{calendarTypeText(entry)}</TableCell>
                <TableCell role="cell" className={cn(CELL, META, "max-sm:order-6 max-sm:pt-[4px]")}>Everyone</TableCell>
                <TableCell role="cell" className={cn(CELL, META, DOT, "max-sm:order-5 max-sm:pt-[4px]")}>{holding.length ? holding.map((period) => period.name).join(", ") : "No period yet"}</TableCell>
                <TableCell role="cell" className={cn(CELL, "max-sm:order-2 max-sm:p-0")}><Badge variant={upcoming ? "success" : "secondary"}>{upcoming ? "Upcoming" : "Past"}</Badge></TableCell>
                <TableCell role="cell" className={cn(CELL, "max-sm:order-7 max-sm:basis-full max-sm:p-0 max-sm:pt-[6px]")}>
                  <div className="flex justify-end gap-[4px] max-sm:-ml-[8px] max-sm:justify-start">
                    <Button type="button" variant="ghost" size="sm" aria-label={`Edit ${entry.name}`} onClick={() => onEdit(entry)} className="h-auto px-[8px] py-[4px] text-primary">Edit</Button>
                    <Button type="button" variant="ghost" size="sm" aria-label={`Remove ${entry.name}`} onClick={() => onRemove(entry)} className="h-auto px-[8px] py-[4px] text-[#9a3412]">Remove</Button>
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
