"use client";

import Link from "next/link";
import { Search } from "lucide-react";
import { Select, SelectContent, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

/**
 * Filter controls shared with the other Bren Raphael's systems: the CRMS Tickets toolbar (purple when a filter
 * is set, Clear filters at the right) and the IMS Dashboard toolbar (solid purple for the chosen segment).
 */
export const CONTROL = "inline-flex h-9 shrink-0 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm leading-[normal] transition-colors";
export const CONTROL_OFF = "border-input bg-card text-foreground hover:bg-muted";
/** A filter that is set: the CRMS purple tint. */
export const CONTROL_ON = "border-primary bg-accent text-primary";

/** A dropdown filter that turns purple while it holds anything but its "any" value. */
export function FilterSelect({ label, value, anyValue, onChange, children }: {
  label: string; value: string; anyValue: string; onChange: (value: string) => void; children: React.ReactNode;
}) {
  const active = value !== anyValue;
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className={cn(CONTROL, "w-auto min-w-[150px] justify-between shadow-none", active ? CONTROL_ON : CONTROL_OFF)}>
        <span className={active ? "text-primary/80" : "text-muted-foreground"}>{label}:</span>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>{children}</SelectContent>
    </Select>
  );
}

/** An on/off filter chip. */
export function FilterChip({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={pressed} onClick={onClick} className={cn(CONTROL, "font-medium", pressed ? CONTROL_ON : CONTROL_OFF)}>
      {children}
    </button>
  );
}

export type Segment = { key: string; label: string; href: string; onClick?: (event: React.MouseEvent) => void };

/** One-of-several choice as links, the chosen one solid purple (IMS period buttons). */
export function SegmentedLinks({ label, segments, current }: { label: string; segments: Segment[]; current: string }) {
  return (
    <div role="group" aria-label={label} className="flex items-center gap-1.5">
      {segments.map((segment) => {
        const on = segment.key === current;
        return (
          <Link key={segment.key} href={segment.href} onClick={segment.onClick} aria-current={on ? "true" : undefined}
            className={cn(CONTROL, "font-medium", on ? "border-primary bg-primary text-primary-foreground" : CONTROL_OFF)}>
            {segment.label}
          </Link>
        );
      })}
    </div>
  );
}

/** A search box with a leading icon (IMS SearchInput, CRMS ChatSearchInput). */
export function SearchBox({ label, placeholder, value, onChange }: { label: string; placeholder: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="flex h-9 w-full max-w-[280px] items-center gap-2 rounded-lg border border-input bg-card px-3 text-sm text-foreground focus-within:border-primary">
      <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <input type="search" aria-label={label} placeholder={placeholder} value={value} maxLength={100}
        onChange={(event) => onChange(event.target.value)}
        className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground/70" />
    </label>
  );
}

/** The text link at the end of a filter row. */
export function ClearFilters({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="ml-auto cursor-pointer text-sm font-medium leading-[normal] text-primary hover:underline">
      Clear filters
    </button>
  );
}
