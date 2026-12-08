"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useTrackedTransition } from "@/hooks/use-loading-bar";
import { renameWorkplace, setWorkplaceActive } from "@/app/(hrms)/employee-information/workplaces/actions";
import { cleanSiteName, SITE_NAME_MAX } from "@/lib/workplaces/site-name";

/** Rename, close and reopen for one HRMS-managed site. A POS row never gets these. */
export function SiteActions({ id, name, isActive }: { id: number; name: string; isActive: boolean }) {
  const [renaming, setRenaming] = useState(false);
  const [value, setValue] = useState(name);
  const [error, setError] = useState<string>();
  const [busy, start] = useTrackedTransition();
  const save = () => {
    const checked = cleanSiteName(value);
    if ("problem" in checked) return setError(checked.problem);
    setError(undefined);
    start(async () => {
      const result = await renameWorkplace(id, checked.name);
      if (result.error) setError(result.error); else setRenaming(false);
    });
  };
  const toggle = () => start(async () => { const result = await setWorkplaceActive(id, !isActive); if (result.error) setError(result.error); });
  return (
    <div className="flex justify-end gap-xs">
      <Button variant="outline" size="sm" onClick={() => { setValue(name); setError(undefined); setRenaming(true); }}>Rename</Button>
      <Button variant="outline" size="sm" disabled={busy} onClick={toggle}>{isActive ? "Close" : "Reopen"}</Button>
      <Dialog open={renaming} onOpenChange={setRenaming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename workplace</DialogTitle>
            <DialogDescription>People, draft offers and job postings here take the new name. Sent offers keep the name they were sent with, and no transfer is recorded.</DialogDescription>
          </DialogHeader>
          <form onSubmit={(event) => { event.preventDefault(); save(); }} className="flex flex-col gap-xs">
            <Input value={value} maxLength={SITE_NAME_MAX} onChange={(event) => setValue(event.target.value)} aria-label="Workplace name" aria-invalid={Boolean(error)} autoFocus />
            {error && <p role="alert" className="text-[13px] text-destructive">{error}</p>}
            <DialogFooter className="pt-sm">
              <Button type="button" variant="outline" onClick={() => setRenaming(false)}>Cancel</Button>
              <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {error && !renaming && <p role="alert" className="sr-only">{error}</p>}
    </div>
  );
}
