"use client";

import { createContext, useContext, useEffect, useRef } from "react";
import { TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

type Opener = { current: (() => void) | null };
const Context = createContext<Opener | null>(null);

/**
 * Lets the panel or modal inside a clickable Onboarding row be opened by a click on the row: it hands the row the
 * function that opens it. True inside a clickable row, where the panel shows no button of its own.
 */
export function useRowOpener(open: () => void, enabled = true) {
  const openerRef = useContext(Context);
  const active = enabled && openerRef !== null;
  useEffect(() => {
    if (!active) return;
    openerRef.current = open;
    return () => { openerRef.current = null; };
  });
  return active;
}

/** Clicks on these, inside the row, do their own thing and do not open the row. */
const OWN_CLICK = "button, a, input, label, [role=checkbox], [data-row-ignore]";

/**
 * An Onboarding row that opens its panel (View request) or its actions modal when clicked anywhere, or on Enter or
 * Space when focused. Clicks from the open panel or modal, which React bubbles through the portal, are ignored.
 */
export function ClickableRow({ id, label, className, children }: { id: string; label: string; className?: string; children: React.ReactNode }) {
  const openerRef = useRef<() => void>(null);
  const open = () => openerRef.current?.();
  const onClick = (event: React.MouseEvent<HTMLTableRowElement>) => {
    const target = event.target as HTMLElement;
    if (!event.currentTarget.contains(target) || target.closest(OWN_CLICK)) return;
    open();
  };
  const onKeyDown = (event: React.KeyboardEvent<HTMLTableRowElement>) => {
    if (event.target !== event.currentTarget || (event.key !== "Enter" && event.key !== " ")) return;
    event.preventDefault();
    open();
  };
  return (
    <Context.Provider value={openerRef}>
      <TableRow id={id} tabIndex={0} aria-label={label} onClick={onClick} onKeyDown={onKeyDown}
        className={cn(className, "cursor-pointer hover:bg-[#faf8fc] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#5b2a86]")}>
        {children}
      </TableRow>
    </Context.Provider>
  );
}
