"use client";

import type { UnlinkedPerson } from "@/lib/attendance-import/matcher";

/** Employee id chosen for each device number; empty text while HR has not chosen. */
export type LinkPicks = Record<string, string>;

/** The picks to start from: the one Employee the first name points to, never anything more. HR confirms or changes each. */
export function suggestedPicks(unlinked: readonly UnlinkedPerson[]): LinkPicks {
  return Object.fromEntries(unlinked.map((person) => [person.deviceId, person.suggested ? String(person.suggested.employeeId) : ""]));
}

const FIELD = "min-w-0 flex-1 rounded-lg border border-zinc-200 bg-white px-[12px] py-[9px] text-sm text-zinc-900 outline-none focus:border-[#8b5cf6]";

/** Step 3: tie each device number the system does not know to an Employee, once. The name in the file is only a hint. */
export function ImportLinkStep({ linked, people, unlinked, picks, skip, onPick, onSkip }: {
  linked: number; people: number; unlinked: UnlinkedPerson[]; picks: LinkPicks; skip: boolean; onPick: (deviceId: string, employeeId: string) => void; onSkip: (value: boolean) => void;
}) {
  const taken = new Set(Object.values(picks).filter(Boolean));
  return (
    <>
      <p className="rounded-lg bg-[#f7f5fa] p-[12px] text-[13px] text-[#5a5368]">
        {linked} of {people} people already match a saved Biometric ID. Confirm the other {unlinked.length} once and they match automatically from now on. The file&apos;s name is only a hint.
      </p>
      {unlinked.map((person) => {
        const picked = picks[person.deviceId] ?? "";
        const suggestedHere = person.suggested !== null && String(person.suggested.employeeId) === picked;
        return (
          <div key={person.deviceId} className="flex items-center gap-[12px]">
            <label htmlFor={`link-${person.deviceId}`} className="flex w-[120px] shrink-0 flex-col">
              <span className="text-sm font-medium text-[#18181b]">ID {person.deviceId}</span>
              <span className="truncate text-xs text-[#71717a]">file says {person.firstName.toUpperCase() || "no name"}</span>
            </label>
            <select id={`link-${person.deviceId}`} value={picked} onChange={(event) => onPick(person.deviceId, event.target.value)} className={FIELD}>
              <option value="">Choose an employee</option>
              {person.choices.map((choice) => <option key={choice.employeeId} value={choice.employeeId} disabled={taken.has(String(choice.employeeId)) && String(choice.employeeId) !== picked}>{choice.name}</option>)}
            </select>
            {suggestedHere
              ? <span className="shrink-0 rounded-full bg-[#dcfce7] px-[8px] py-[2px] text-xs font-medium text-[#166534]">Suggested</span>
              : !picked && <span className="shrink-0 rounded-full bg-[#fef3c7] px-[8px] py-[2px] text-xs font-medium text-[#92400e]">Needs a choice</span>}
          </div>
        );
      })}
      <label className="flex cursor-pointer items-center gap-[10px] text-sm text-[#18181b]">
        <input type="checkbox" checked={skip} onChange={(event) => onSkip(event.target.checked)} className="size-4 accent-[#5b2a86]" />
        Skip rows for IDs I leave unlinked
      </label>
    </>
  );
}
