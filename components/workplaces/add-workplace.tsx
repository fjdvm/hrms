"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useTrackedTransition } from "@/hooks/use-loading-bar";
import { addWorkplace } from "@/app/(hrms)/employee-information/workplaces/actions";
import { cleanSiteName, SITE_NAME_MAX } from "@/lib/workplaces/site-name";

/** Adds an HRMS-managed site (main kitchen, an office). Stores and bazaars are added in the POS, never here. */
export function AddWorkplace() {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string>();
  const [busy, start] = useTrackedTransition();
  const submit = () => {
    const checked = cleanSiteName(name);
    if ("problem" in checked) return setError(checked.problem);
    setError(undefined);
    start(async () => {
      const result = await addWorkplace(checked.name);
      if (result.error) setError(result.error); else { setOpen(false); setName(""); }
    });
  };
  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (!next) { setName(""); setError(undefined); } }}>
      <DialogTrigger asChild><Button><Plus className="size-4" aria-hidden /> Add workplace</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add a workplace</DialogTitle>
          <DialogDescription>For a place that is not a POS store or bazaar, such as the main kitchen or an office.</DialogDescription>
        </DialogHeader>
        <form onSubmit={(event) => { event.preventDefault(); submit(); }} className="flex flex-col gap-xs">
          <label htmlFor="workplace-name" className="text-[13px] font-medium text-zinc-800">Name</label>
          <Input id="workplace-name" value={name} maxLength={SITE_NAME_MAX} onChange={(event) => setName(event.target.value)} aria-invalid={Boolean(error)} autoFocus />
          {error && <p role="alert" className="text-[13px] text-destructive">{error}</p>}
          <DialogFooter className="pt-sm">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? "Adding…" : "Add workplace"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
