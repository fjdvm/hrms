"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useTrackedTransition } from "@/hooks/use-loading-bar";
import { linkFormerEmployee, searchFormerEmployees } from "@/app/(hrms)/applicants/[id]/previous-employee-actions";
import { SEARCH_MIN, cleanSearch, type FormerEmployee } from "@/lib/previous-employee-terms";

/** HR flags a former employee the name check missed: search past employees by name or Employee ID, then link. The flag is reviewed like any other. */
export function LinkFormerEmployee({ applicationId, applicantName }: { applicationId: number; applicantName: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [found, setFound] = useState<FormerEmployee[]>();
  const [error, setError] = useState<string>();
  const [busy, startWork] = useTrackedTransition();
  const search = () => startWork(async () => {
    setError(undefined);
    const result = await searchFormerEmployees(text);
    if (result.error) setError(result.error); else setFound(result.found);
  });
  const link = (employee: FormerEmployee) => startWork(async () => {
    const result = await linkFormerEmployee(applicationId, employee.id);
    if (result.error) return setError(result.error);
    setOpen(false);
  });
  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (next) { setText(""); setFound(undefined); setError(undefined); } }}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="h-auto px-[14px] py-[9px] shadow-none">Link a former employee</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-32px)] overflow-y-auto sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>Link a former employee</DialogTitle>
          <DialogDescription>Find the person {applicantName} may be by name or Employee ID. Only past employees are listed.</DialogDescription>
        </DialogHeader>
        <form className="flex gap-[8px]" onSubmit={(event) => { event.preventDefault(); search(); }}>
          <label htmlFor="former-employee-search" className="sr-only">Name or Employee ID</label>
          <input id="former-employee-search" value={text} onChange={(event) => setText(event.target.value)} maxLength={60} placeholder="Name or Employee ID" className="w-full border border-zinc-200 bg-white px-[12px] py-[9px] text-sm outline-none focus:border-[#8b5cf6]" />
          <Button type="submit" disabled={busy || cleanSearch(text) === null} className="shadow-none"><Search aria-hidden className="size-4" />Search</Button>
        </form>
        {text.length > 0 && cleanSearch(text) === null && <p className="text-xs text-zinc-500">Type at least {SEARCH_MIN} characters.</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {found && !found.length && <p role="status" className="text-sm text-zinc-600">No past employee matches.</p>}
        {found && found.length > 0 && (
          <ul className="flex flex-col border border-[#ebebeb]">
            {found.map((employee) => (
              <li key={employee.id} className="flex items-center gap-[10px] border-b border-[#ebebeb] px-[12px] py-[8px] last:border-b-0">
                <div className="flex min-w-0 flex-1 flex-col"><p className="truncate text-sm font-medium text-zinc-900">{employee.name}</p><p className="truncate text-xs text-zinc-500">{employee.employeeNumber} · {employee.position} · {employee.branch}</p></div>
                <Button type="button" variant="outline" disabled={busy} onClick={() => link(employee)} className="h-auto px-[12px] py-[6px] text-[13px] shadow-none">Link</Button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
