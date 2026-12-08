"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CELL, HEAD, TABLE_PANEL } from "@/components/hiring/parts";
import { refreshWorkplacesFromPos } from "@/app/(hrms)/employee-information/workplaces/actions";
import type { WorkplaceRow } from "@/lib/workplaces/service";
import { SiteActions } from "./site-actions";

const WHY: Record<string, string> = {
  "not-configured": "The POS is not set up for HRMS yet.", unreachable: "Couldn't reach the POS.", rejected: "The POS sent a list HRMS could not use.",
  "name-clash": "A POS branch has the same name as an HRMS workplace. Rename the HRMS one.", failed: "The POS list could not be applied.",
};

/** The stored list, shown at once. The POS is read once when the screen opens (a single request, never on a timer or on focus) and the list refreshes only if it changed. */
export function WorkplacesTable({ rows }: { rows: WorkplaceRow[] }) {
  const router = useRouter();
  const [note, setNote] = useState<string>();
  const [reading, setReading] = useState(true);
  const asked = useRef(false);
  const latest = rows.map((row) => row.syncedAt).filter(Boolean).sort().at(-1);

  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    refreshWorkplacesFromPos().then((result) => {
      if (!result.ok) setNote(`${WHY[result.reason] ?? WHY.failed}${latest ? ` Showing the list from ${latest}.` : ""}`);
      else router.refresh();
    }).catch(() => setNote(WHY.failed)).finally(() => setReading(false));
  }, [latest, router]);

  return (
    <div className="flex flex-col gap-[20px]">
      <p className="text-sm text-muted-foreground" role="status" aria-live="polite">{reading ? "Checking the POS for changes…" : (note ?? (latest ? `Stores and bazaars are up to date with the POS (${latest}).` : "No POS stores or bazaars yet."))}</p>
      <div className={TABLE_PANEL}>
        <Table>
          <TableHeader><TableRow>
            <TableHead className={HEAD}>Workplace</TableHead><TableHead className={HEAD}>Kind</TableHead><TableHead className={HEAD}>Status</TableHead>
            <TableHead className={HEAD}>Employees</TableHead><TableHead className={HEAD}><span className="sr-only">Actions</span></TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {rows.length === 0 && <TableRow><TableCell colSpan={5} className="py-8 text-center text-muted-foreground">No workplaces yet.</TableCell></TableRow>}
            {rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell className={CELL}>{row.name}</TableCell>
                <TableCell className={CELL}>{row.source === "pos" ? `${row.type} · managed in POS` : "HRMS site"}</TableCell>
                <TableCell className={CELL}><Badge variant={row.isActive ? "secondary" : "outline"}>{row.isActive ? "Active" : "Closed"}</Badge></TableCell>
                <TableCell className={CELL}>{row.employees}</TableCell>
                <TableCell className={CELL}>{row.source === "hrms" ? <SiteActions id={row.id} name={row.name} isActive={row.isActive} /> : null}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
