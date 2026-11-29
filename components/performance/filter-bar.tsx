"use client";

import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/** The row of chips and the search box, shared by the Performance list and the Company calendar so they stay the same. */
export const FILTER_BAR = "flex flex-col gap-[16px] sm:flex-row sm:flex-wrap sm:items-center sm:gap-[12px]";
/** The chips: one row that scrolls sideways below `sm` (a chip cut off at the edge shows there is more), wrapping beside the search from `sm` up. */
export const FILTER_CHIPS = "flex min-w-0 gap-xs overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:flex-1 sm:flex-wrap sm:overflow-visible";
/** The search box: its own full-width row on a phone, 240 px beside the chips from `sm` up. */
export const FILTER_SEARCH = "relative w-full sm:w-[240px] sm:max-w-full";

type Props<T extends string> = {
  /** The accessible name of the chip group, e.g. "Status" or "Type". */
  label: string;
  tabs: readonly T[];
  active: T;
  counts: Record<T, number>;
  onChange: (tab: T) => void;
  searchLabel: string;
  search: string;
  onSearch: (value: string) => void;
  placeholder: string;
};

/** Chips with their counts on the left (scrolling sideways on a phone) and a search on the right (below the chips on a phone). */
export function FilterBar<T extends string>({ label, tabs, active, counts, onChange, searchLabel, search, onSearch, placeholder }: Props<T>) {
  return (
    <div className={FILTER_BAR}>
      <div role="group" aria-label={label} className={FILTER_CHIPS}>
        {tabs.map((name) => (
          <button key={name} type="button" aria-pressed={name === active} onClick={() => onChange(name)}
            className={cn("shrink-0 whitespace-nowrap rounded-lg px-[14px] py-[8px] text-sm font-medium text-muted-foreground hover:text-foreground", name === active && "bg-accent text-primary hover:text-primary")}>
            {name} {counts[name]}
          </button>
        ))}
      </div>
      <label className={FILTER_SEARCH}>
        <span className="sr-only">{searchLabel}</span>
        <Search aria-hidden className="absolute left-[12px] top-1/2 size-4 -translate-y-1/2 text-zinc-400" />
        <Input type="search" value={search} onChange={(event) => onSearch(event.target.value)} placeholder={placeholder} className="h-[38px] rounded-lg border-[#e6e1ee] pl-[36px] shadow-none" />
      </label>
    </div>
  );
}
