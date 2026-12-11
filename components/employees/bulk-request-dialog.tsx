"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Info, Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { loadAccountRequestOptions, sendAccountRequests } from "@/app/(hrms)/employee-onboarding/actions";
import { BULK_LIMIT, BULK_LIMIT_MESSAGE, type BulkResult } from "@/lib/account-request-bulk";
import { checkBulkDraft, chooseGroupRole, groupProblems, sendableCount, setGroupModules, setHireField, startDraft, toBulkInput, type BulkDraft } from "@/lib/account-request-bulk-form";
import { groupByPosition, type BulkHire } from "@/lib/account-request-group";
import type { AccountRequestOptions } from "@/lib/portal/account-requests";
import { useTrackedTransition } from "@/hooks/use-loading-bar";
import { BulkRequestGroup } from "./bulk-request-group";
import { BulkResultDialog } from "./bulk-result-dialog";
import { FIELD, LABEL } from "./request-field-parts";

const manilaToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

type Phase = "closed" | "form" | "result";

function BulkForm({ hires, options, draft, setDraft, onSent }: { hires: BulkHire[]; options: AccountRequestOptions; draft: BulkDraft; setDraft: (next: BulkDraft) => void; onSent: (result: BulkResult) => void }) {
  const groups = groupByPosition(hires);
  const [showProblems, setShowProblems] = useState(false);
  const [failure, setFailure] = useState<string>();
  const [pending, start] = useTrackedTransition();
  const today = manilaToday();
  const checked = checkBulkDraft(groups, draft);
  const count = sendableCount(groups, draft);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setShowProblems(true);
    if (!checked.ok) return;
    start(async () => {
      const result = await sendAccountRequests(toBulkInput(groups, draft, options));
      if (!result.ok) { setFailure(result.error); return; }
      onSent(result.result);
    });
  };

  return (
    <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 flex-col gap-[16px] overflow-y-auto overscroll-contain px-[24px] py-[20px]">
        <p className="flex gap-[8px] bg-[#eef4fd] px-[12px] py-[10px] text-[13px] text-[#1d4f91]"><Info aria-hidden className="mt-[2px] size-[14px] shrink-0" />
          Each hire becomes its own request, so the admin can still create or decline them one at a time or in bulk.</p>
        {groups.map((group, index) => (
          <BulkRequestGroup key={group.key} group={group} index={index} options={options} state={draft.groups[group.key]} today={today} disabled={pending}
            problems={showProblems || !draft.groups[group.key].matched ? groupProblems(draft.groups[group.key]) : {}}
            hires={draft.hires} hireProblems={showProblems ? checked.hires : {}}
            onRole={(roleId) => setDraft(chooseGroupRole(draft, group.key, roleId, options))}
            onModules={(keys) => setDraft(setGroupModules(draft, group.key, keys))}
            onHire={(id, field, value) => setDraft(setHireField(draft, id, field, value))} />
        ))}
        <div className="flex flex-col gap-[6px]">
          <label htmlFor="bulk-note" className={LABEL}>Note to admin <span className="font-normal text-zinc-400">(optional)</span></label>
          <Textarea id="bulk-note" value={draft.note} disabled={pending} rows={2} className={FIELD} onChange={(e) => setDraft({ ...draft, note: e.target.value })} />
        </div>
        {failure && <p role="alert" className="text-sm text-destructive">{failure}</p>}
      </div>
      <div className="flex shrink-0 items-center justify-end gap-[8px] border-t border-[#ebebeb] bg-zinc-50 px-[24px] py-[14px]">
        <p className="mr-auto text-xs text-zinc-500">{plural(count, "request")} · “Needs access from” defaults to each hire’s start date</p>
        <DialogClose asChild><Button type="button" variant="outline" disabled={pending} className="h-auto border-[#e6e1ee] px-[14px] py-[9px] shadow-none">Cancel</Button></DialogClose>
        <Button type="submit" disabled={pending || count === 0} className="h-auto bg-[#5b2a86] px-[14px] py-[9px]">
          {pending ? <Loader2 className="animate-spin" /> : <Send />}Send {plural(count, "request")}
        </Button>
      </div>
    </form>
  );
}

/**
 * Drives "Request user accounts": `start(hires)` opens the form for the picked hires, a send opens the result, and "Fix and retry" reopens the form
 * with only the Not sent hires and everything typed so far. `onSent` receives the Employee ids that were sent so the selection can drop them.
 */
export function useBulkRequest({ onSent }: { onSent: (ids: number[]) => void }) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("closed");
  const [batch, setBatch] = useState<BulkHire[]>([]);
  const [shown, setShown] = useState<BulkHire[]>([]);
  const [options, setOptions] = useState<AccountRequestOptions>();
  const [draft, setDraft] = useState<BulkDraft>();
  const [message, setMessage] = useState<string>();
  const [result, setResult] = useState<BulkResult>();

  const close = () => { setPhase("closed"); setOptions(undefined); setDraft(undefined); setMessage(undefined); setResult(undefined); };

  const start = async (hires: BulkHire[]) => {
    setBatch(hires); setShown(hires); setResult(undefined); setDraft(undefined);
    if (hires.length > BULK_LIMIT) { setOptions(undefined); setMessage(BULK_LIMIT_MESSAGE); setPhase("form"); return; }
    setMessage(undefined); setOptions(undefined); setPhase("form");
    const loaded = await loadAccountRequestOptions();
    if (!loaded.ok) { setMessage(loaded.error); return; }
    setOptions(loaded.options);
    setDraft(startDraft(undefined, groupByPosition(hires), loaded.options));
  };

  const sent = (next: BulkResult) => {
    setResult(next);
    setPhase("result");
    onSent(next.outcomes.flatMap((o) => (o.status === "sent" ? [o.employeeId] : [])));
    router.refresh();
  };

  const retry = () => {
    if (!result || !options || !draft) return;
    const left = batch.filter((hire) => result.outcomes.some((o) => o.status === "not-sent" && o.employeeId === hire.id));
    setShown(left);
    setDraft(startDraft(draft, groupByPosition(left), options));
    setPhase("form");
  };

  const node = (
    <>
      <Dialog open={phase === "form"} onOpenChange={(next) => { if (!next) close(); }}>
        <DialogContent showClose={false} overlayClassName="bg-[rgba(18,13,26,0.45)]" className="flex max-h-[90vh] w-[calc(100vw-32px)] max-w-[760px] flex-col gap-0 overflow-hidden border-0 p-0 sm:max-w-[760px] md:max-w-[760px] lg:max-w-[760px]">
          <div className="flex shrink-0 flex-col gap-[3px] border-b border-[#ebebeb] px-[24px] pb-[16px] pt-[20px]">
            <DialogTitle className="text-[17px] font-semibold leading-[normal] tracking-normal text-foreground">Request user accounts</DialogTitle>
            <DialogDescription className="text-[13px] leading-[normal] text-zinc-500">{plural(shown.length, "new hire")} · sent to the admin portal as one batch</DialogDescription>
          </div>
          {options && draft ? <BulkForm hires={shown} options={options} draft={draft} setDraft={setDraft} onSent={sent} />
            : <p role={message ? "alert" : "status"} className={`px-[24px] py-[28px] text-sm ${message ? "text-destructive" : "text-zinc-500"}`}>{message ?? "Loading…"}</p>}
        </DialogContent>
      </Dialog>
      {result && <BulkResultDialog result={result} open={phase === "result"} retrying={false} onClose={close} onRetry={retry} />}
    </>
  );
  return { start, node };
}
