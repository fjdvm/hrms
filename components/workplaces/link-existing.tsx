"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useTrackedTransition } from "@/hooks/use-loading-bar";
import { linkExistingRecords } from "@/app/(hrms)/employee-information/workplaces/actions";
import type { BackfillGroup } from "@/lib/workplaces/backfill";

const SKIP = "skip";
const CREATE = "create";
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * The records that still hold a branch typed as free text, each with the workplace HRMS thinks it means. HR confirms, picks another, creates an
 * HRMS site for it or skips it. Linking records which workplace the text meant; it does not change the text or count as a transfer.
 */
export function LinkExisting({ groups, workplaces }: { groups: BackfillGroup[]; workplaces: { id: number; name: string }[] }) {
  const router = useRouter();
  const [picked, setPicked] = useState<Record<string, string>>(() => Object.fromEntries(groups.map((g) => [g.key, g.suggestion ? String(g.suggestion.id) : SKIP])));
  const [note, setNote] = useState<string>();
  const [error, setError] = useState<string>();
  const [busy, start] = useTrackedTransition();
  if (!groups.length) return null;
  const chosen = groups.filter((g) => (picked[g.key] ?? SKIP) !== SKIP);
  const save = () => {
    setError(undefined); setNote(undefined);
    start(async () => {
      const result = await linkExistingRecords(chosen.map((g) => picked[g.key] === CREATE ? { key: g.key, create: g.text } : { key: g.key, workplaceId: Number(picked[g.key]) }));
      if (result.error) return setError(result.error);
      const done = result.linked;
      setNote(done ? `Linked ${count(done.employees, "employee")}, ${count(done.offers, "offer")} and ${count(done.postings, "job posting")}.` : "Nothing to link.");
      router.refresh();
    });
  };
  return (
    <section aria-labelledby="link-existing-title" className="flex flex-col gap-xs border bg-white p-lg">
      <h2 id="link-existing-title" className="text-base font-semibold">Link existing records</h2>
      <p className="text-sm text-muted-foreground">These branches were typed as text before workplaces existed. Confirm the workplace each one means. The text on the records stays as it is, and no transfer is recorded.</p>
      <ul className="flex flex-col divide-y">
        {groups.map((g) => (
          <li key={g.key} className="flex flex-wrap items-center justify-between gap-sm py-sm">
            <div className="min-w-0">
              <p className="truncate font-medium">{g.text}</p>
              <p className="text-[13px] text-muted-foreground">{[g.employees && count(g.employees, "employee"), g.offers && count(g.offers, "offer"), g.postings && count(g.postings, "job posting")].filter(Boolean).join(", ")}</p>
            </div>
            <select aria-label={`Workplace for ${g.text}`} value={picked[g.key] ?? SKIP} onChange={(event) => setPicked({ ...picked, [g.key]: event.target.value })}
              className="h-9 w-full shrink-0 truncate border bg-white px-sm text-sm sm:w-[320px]">
              <option value={SKIP}>Skip for now</option>
              <option value={CREATE}>Create HRMS site “{g.text}”</option>
              {workplaces.map((w) => <option key={w.id} value={String(w.id)}>{w.name}</option>)}
            </select>
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="text-[13px] text-destructive">{error}</p>}
      {note && <p role="status" className="text-[13px] text-muted-foreground">{note}</p>}
      <div><Button disabled={busy || !chosen.length} onClick={save}>{busy ? "Linking…" : `Link ${count(chosen.length, "branch")}`}</Button></div>
    </section>
  );
}
