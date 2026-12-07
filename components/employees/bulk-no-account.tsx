"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { markNoAccountNeededMany } from "@/app/(hrms)/employee-onboarding/actions";
import type { NoAccountBulkResult } from "@/lib/no-account-bulk";
import type { BulkHire } from "@/lib/account-request-group";
import { useTrackedTransition } from "@/hooks/use-loading-bar";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** "3 marked" or "2 marked, 1 needs attention": the heading of the result dialog. */
export const noAccountTitle = ({ marked, notMarked }: Pick<NoAccountBulkResult, "marked" | "notMarked">) =>
  notMarked === 0 ? `${marked} marked as no account needed` : marked === 0 ? `${notMarked} not marked` : `${marked} marked, ${notMarked} ${notMarked === 1 ? "needs" : "need"} attention`;

/**
 * Drives "No account needed" on the selection: `start(hires)` asks once, a confirm marks every hire through the single action, and the result lists
 * each hire. `onDone` receives the ids that were marked so the selection can drop them; the ones not marked stay selected.
 */
export function useBulkNoAccount({ onDone }: { onDone: (ids: number[]) => void }) {
  const router = useRouter();
  const [hires, setHires] = useState<BulkHire[]>();
  const [result, setResult] = useState<NoAccountBulkResult>();
  const [error, setError] = useState<string>();
  const [pending, run] = useTrackedTransition();

  const confirm = (event: React.MouseEvent) => {
    event.preventDefault(); // keep the dialog open until the server answers
    if (!hires) return;
    setError(undefined);
    run(async () => {
      const answer = await markNoAccountNeededMany(hires.map((hire) => hire.id));
      if (!answer.ok) { setError(answer.error); return; }
      setResult(answer.result);
      setHires(undefined);
      onDone(answer.result.outcomes.flatMap((o) => (o.status === "marked" ? [o.employeeId] : [])));
      router.refresh();
    });
  };

  const node = (
    <>
      <AlertDialog open={Boolean(hires)} onOpenChange={(next) => { if (!next && !pending) { setHires(undefined); setError(undefined); } }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Mark {plural(hires?.length ?? 0, "new hire")} as needing no account?</AlertDialogTitle>
            <AlertDialogDescription>
              No Portal account will be requested for them. Each starts on their start date, or the next morning if it has passed. You can undo this for each until they have started.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={pending} onClick={confirm}>{pending ? "Saving…" : "Mark as no account needed"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {result && (
        <Dialog open onOpenChange={(next) => { if (!next) setResult(undefined); }}>
          <DialogContent showClose={false} overlayClassName="bg-[rgba(18,13,26,0.45)]" className="w-[calc(100vw-32px)] max-w-[580px] gap-0 border-0 p-0 sm:max-w-[580px] md:max-w-[580px] lg:max-w-[580px]">
            <div className="flex flex-col gap-[3px] border-b border-[#ebebeb] px-[24px] pb-[16px] pt-[20px]">
              <DialogTitle className="text-[17px] font-semibold leading-[normal] tracking-normal text-foreground">{noAccountTitle(result)}</DialogTitle>
              <DialogDescription className="text-[13px] leading-[normal] text-zinc-500">Each hire is handled on its own, one failure doesn’t stop the others.</DialogDescription>
            </div>
            <div className="flex max-h-[calc(100vh-260px)] flex-col gap-[12px] overflow-y-auto px-[24px] py-[20px]">
              <ul className="flex flex-col gap-[10px]">
                {result.outcomes.map((outcome) => {
                  const done = outcome.status === "marked";
                  return (
                    <li key={outcome.employeeId} className={`flex items-center gap-[12px] border px-[16px] py-[12px] ${done ? "border-[#e6e1ee]" : "border-[#f3c4c4] bg-[#fdf1f1]"}`}>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-zinc-900">{outcome.name}</p>
                        <p className={`text-xs ${done ? "text-zinc-500" : "text-[#b42318]"}`}>{done ? "No account needed · you can undo until they start" : outcome.message}</p>
                      </div>
                      <span className={`shrink-0 rounded-full px-[8px] py-[2px] text-[11px] font-medium ${done ? "bg-[#e7f6ec] text-[#15803d]" : "bg-white text-[#b42318]"}`}>{done ? "Marked" : "Not marked"}</span>
                    </li>
                  );
                })}
              </ul>
              <p className="flex gap-[8px] bg-zinc-100 px-[12px] py-[10px] text-[13px] text-zinc-600"><Info aria-hidden className="mt-[2px] size-[14px] shrink-0" />
                Marked hires move to the No account needed tab.{result.notMarked > 0 && " Hires not marked stay selected."}</p>
            </div>
            <div className="flex items-center justify-end border-t border-[#ebebeb] bg-zinc-50 px-[24px] py-[14px]">
              <Button type="button" onClick={() => setResult(undefined)} className="h-auto bg-[#5b2a86] px-[14px] py-[9px]">Close</Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
  return { start: (picked: BulkHire[]) => { setError(undefined); setHires(picked); }, node };
}
