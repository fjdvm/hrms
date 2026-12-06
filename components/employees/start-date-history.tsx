"use client";

import { useState } from "react";
import { File as FileIcon, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { loadStartDateHistory } from "@/app/(hrms)/employee-information/[id]/start-date-actions";
import { formatEmployeeDate } from "@/lib/employee-view";
import type { StartDateHistoryEntry } from "@/lib/start-date-change";
import { changeStamp, changesLabel, entryContext, originalNote } from "@/lib/start-date-view";

type Props = { employeeId: number; name: string; position: string; changes: number };

function Entry({ entry }: { entry: StartDateHistoryEntry }) {
  return (
    <li className="flex gap-[12px]">
      <span aria-hidden className={`mt-[6px] size-[8px] shrink-0 rounded-full ${entry.current ? "bg-[#5b2a86]" : "bg-zinc-300"}`} />
      <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
        <div className="flex items-center gap-[8px]">
          <span className="text-sm font-semibold text-[#1f1a2e]">{formatEmployeeDate(entry.startDate)}</span>
          {entry.current && <span className="rounded-full bg-green-50 px-[8px] py-[2px] text-[11px] font-medium text-green-800">Current</span>}
        </div>
        <p className="text-xs text-zinc-500">{entryContext(entry)}</p>
        <p className="text-[13px] text-zinc-800">{entry.original ? originalNote(entry) : entry.remark}</p>
        <p className="text-xs text-zinc-500">{entry.actorName} · {entry.original ? formatEmployeeDate(entry.occurredAt) : changeStamp(entry.occurredAt)}</p>
        {entry.proofUrl && entry.proofFileName && (
          <a href={entry.proofUrl} target="_blank" rel="noreferrer" className="mt-[2px] inline-flex max-w-full items-center gap-[6px] self-start rounded-md border border-zinc-200 px-[8px] py-[4px] text-xs text-zinc-800 hover:bg-zinc-50">
            <FileIcon aria-hidden className="size-[14px] shrink-0" /><span className="truncate">{entry.proofFileName}</span>
          </a>
        )}
      </div>
    </li>
  );
}

/** Skeleton sized like two entries, so nothing shifts when the history loads. */
const HistorySkeleton = () => (
  <div aria-hidden className="flex flex-col gap-[16px]">
    {[0, 1].map((row) => (
      <div key={row} className="flex gap-[12px]"><Skeleton className="mt-[6px] size-[8px] rounded-full" /><div className="flex flex-1 flex-col gap-[6px]"><Skeleton className="h-[16px] w-[120px]" /><Skeleton className="h-[14px] w-[200px]" /><Skeleton className="h-[16px] w-[260px]" /><Skeleton className="h-[14px] w-[180px]" /></div></div>
    ))}
  </div>
);

/** Every change to an Onboarding Employee's start date, newest first, with the original date from the accepted Offer last. Loaded on open. */
export function StartDateHistory({ employeeId, name, position, changes }: Props) {
  const [entries, setEntries] = useState<StartDateHistoryEntry[]>();
  const [error, setError] = useState<string>();
  const load = (open: boolean) => {
    if (!open) return;
    setEntries(undefined);
    setError(undefined);
    loadStartDateHistory(employeeId).then((result) => (result.entries ? setEntries(result.entries) : setError(result.error ?? "The history could not be loaded."))).catch(() => setError("The history could not be loaded."));
  };
  return (
    <Dialog onOpenChange={load}>
      <DialogTrigger asChild>
        <Button type="button" variant="ghost" size="sm" className="h-auto px-[6px] py-[2px] text-xs text-primary shadow-none hover:underline">Start date history</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Start date history</DialogTitle>
          <DialogDescription>{name} · {position}</DialogDescription>
        </DialogHeader>
        {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : entries ? <ul className="flex flex-col gap-[16px]">{entries.map((entry) => <Entry key={entry.id} entry={entry} />)}</ul> : <HistorySkeleton />}
        <div role="note" className="flex gap-[10px] rounded-lg border border-zinc-200 bg-zinc-100 px-[14px] py-[12px] text-[13px] text-zinc-600">
          <Info aria-hidden className="mt-px size-4 shrink-0" />
          <span>Each change keeps its remark and proof. Applicants are emailed by default, with no limit on changes while Onboarding.</span>
        </div>
        <DialogFooter>
          <span className="mr-auto self-center text-xs text-zinc-500">{changesLabel(changes)}</span>
          <DialogClose asChild><Button type="button" variant="outline" className="shadow-none">Close</Button></DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
