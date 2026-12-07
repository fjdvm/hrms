"use client";

import { createContext, useContext, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { isBulkHire, type BulkHire } from "@/lib/account-request-group";
import { withoutSent } from "@/lib/account-request-bulk-form";
import { useBulkNoAccount } from "./bulk-no-account";
import { useBulkRequest } from "./bulk-request-dialog";
import { headerState, pickedInView, positionSummary, toggleAll, toggleOne, type SelectableHire } from "@/lib/onboarding-selection";

type SelectionRow = SelectableHire & Partial<BulkHire>;
type Selection = { rows: SelectionRow[]; picked: ReadonlySet<number>; set: Dispatch<SetStateAction<ReadonlySet<number>>> };
const Context = createContext<Selection | null>(null);
const use = () => { const value = useContext(Context); if (!value) throw new Error("Onboarding selection used outside its provider"); return value; };

/**
 * Selection lives here, in the client, and nothing is sent anywhere. `rows` are the hires in the current view; a hire that leaves the view (another
 * tab, Position or search) is no longer counted. Server-rendered table and bar sit inside as children.
 */
export function OnboardingSelection({ rows, children }: { rows: SelectionRow[]; children: React.ReactNode }) {
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set());
  const value = useMemo(() => ({ rows, picked, set: setPicked }), [rows, picked]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

/** The checkbox of one hire who still needs an account. */
export function RowCheckbox({ id, name }: { id: number; name: string }) {
  const { picked, set } = use();
  return <Checkbox aria-label={`Select ${name}`} checked={picked.has(id)} onCheckedChange={(on) => set(toggleOne(picked, id, on === true))} />;
}

/** The header checkbox: every selectable hire in the current view. */
export function HeaderCheckbox() {
  const { rows, picked, set } = use();
  const state = headerState(rows, picked);
  return <Checkbox aria-label="Select all new hires that need an account" checked={state} onCheckedChange={() => set(toggleAll(rows, picked))} />;
}

/** "N selected", their positions, Request user accounts, No account needed and Clear. Nothing shows while nothing is picked, but a result dialog stays until it is closed. */
export function SelectionBar() {
  const { rows, picked, set } = use();
  const bulk = useBulkRequest({ onSent: (ids) => set((current) => withoutSent(current, ids)) });
  const noAccount = useBulkNoAccount({ onDone: (ids) => set((current) => withoutSent(current, ids)) });
  const chosen = pickedInView(rows, picked);
  return (
    <>
      {chosen.length > 0 && (
        <div role="region" aria-label="Selected new hires" className="flex flex-wrap items-center gap-[12px] border border-[#e6e1ee] bg-[#f7f5fa] px-[16px] py-[12px]">
          <p className="text-sm"><span className="font-semibold text-zinc-900">{chosen.length} selected</span>{" "}<span className="text-zinc-500">{positionSummary(chosen)}</span></p>
          <div className="ml-auto flex items-center gap-[8px]">
            <Button type="button" size="sm" className="h-auto bg-[#5b2a86] px-[12px] py-[6px] text-[13px]" onClick={() => bulk.start(chosen.filter(isBulkHire))}><UserPlus aria-hidden />Request user accounts</Button>
            <Button type="button" variant="outline" size="sm" className="h-auto border-[#e6e1ee] bg-white px-[12px] py-[6px] text-[13px] shadow-none" onClick={() => noAccount.start(chosen.filter(isBulkHire))}>No account needed</Button>
            <Button type="button" variant="ghost" className="h-auto px-[12px] py-[6px] text-zinc-500 shadow-none" onClick={() => set(new Set())}>Clear</Button>
          </div>
        </div>
      )}
      {bulk.node}
      {noAccount.node}
    </>
  );
}
