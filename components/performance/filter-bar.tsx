"use client";

import type { ReactNode } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { TAB, TAB_OFF, TAB_ON, TabCount } from "@/components/ui/status-tabs";
import { SEARCH_ICON, SEARCH_INPUT } from "@/components/hiring/parts";
import { cn } from "@/lib/utils";

/** The tab card (the Portal look), shared by the Performance list and the Company calendar so they stay the same. */
export const FILTER_BAR = "flex flex-col rounded-xl border border-border bg-card";
/** The underline tabs: one row that scrolls sideways when it runs out of room, over a divider. */
export const FILTER_CHIPS = "flex min-w-0 gap-5 overflow-x-auto border-b border-border px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden";
/** The filter row under the tabs, holding the search box. */
export const FILTER_ROW = "flex flex-wrap items-center gap-3 px-4 py-3";
/** The search box: full width on a phone, 280 px from `sm` up. */
export const FILTER_SEARCH = "relative w-full sm:w-[280px] sm:max-w-full";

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
  /** More filters, shown after the search in the filter row (the Performance list's Location dropdown). */
  children?: ReactNode;
};

/** Underline tabs with their counts in a card, and the search (and any other filters) in a filter row under them. */
export function FilterBar<T extends string>({ label, tabs, active, counts, onChange, searchLabel, search, onSearch, placeholder, children }: Props<T>) {
  return (
    <div className={FILTER_BAR}>
      <div role="group" aria-label={label} className={FILTER_CHIPS}>
        {tabs.map((name) => (
          <button key={name} type="button" aria-pressed={name === active} onClick={() => onChange(name)}
            className={cn(TAB, name === active ? TAB_ON : TAB_OFF)}>
            {name} <TabCount value={counts[name]} active={name === active} />
          </button>
        ))}
      </div>
      <div className={FILTER_ROW}>
      <label className={FILTER_SEARCH}>
        <span className="sr-only">{searchLabel}</span>
        <Search aria-hidden className={SEARCH_ICON} />
        <Input type="search" value={search} onChange={(event) => onSearch(event.target.value)} placeholder={placeholder} className={SEARCH_INPUT} />
      </label>
      {children}
      </div>
    </div>
  );
}
