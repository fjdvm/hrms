import { Info, Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { BulkOutcome, BulkResult } from "@/lib/account-request-bulk";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** "2 sent, 1 needs attention": the heading of the result dialog. */
export const resultTitle = ({ sent, notSent }: Pick<BulkResult, "sent" | "notSent">) =>
  notSent === 0 ? `${plural(sent, "request")} sent` : sent === 0 ? `${notSent} not sent` : `${sent} sent, ${notSent} ${notSent === 1 ? "needs" : "need"} attention`;

function Row({ outcome }: { outcome: BulkOutcome }) {
  const sent = outcome.status === "sent";
  return (
    <li className={`flex items-center gap-[12px] border px-[16px] py-[12px] ${sent ? "border-[#e6e1ee]" : "border-[#f3c4c4] bg-[#fdf1f1]"}`}>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-zinc-900">{outcome.name}</p>
        <p className={`text-xs ${sent ? "text-zinc-500" : "text-[#b42318]"}`}>{sent ? "Waiting for the admin · sent just now" : outcome.message}</p>
      </div>
      <span className={`shrink-0 rounded-full px-[8px] py-[2px] text-[11px] font-medium ${sent ? "bg-[#e7f6ec] text-[#15803d]" : "bg-white text-[#b42318]"}`}>{sent ? "Sent" : "Not sent"}</span>
    </li>
  );
}

/** Every hire of the last send, Sent or Not sent with the reason. Not sent hires stay selected; "Fix and retry" reopens the form with only them. */
export function BulkResultDialog({ result, open, retrying, onClose, onRetry }: { result: BulkResult; open: boolean; retrying: boolean; onClose: () => void; onRetry: () => void }) {
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent showClose={false} overlayClassName="bg-[rgba(18,13,26,0.45)]" className="w-[calc(100vw-32px)] max-w-[580px] gap-0 border-0 p-0 sm:max-w-[580px] md:max-w-[580px] lg:max-w-[580px]">
        <div className="flex flex-col gap-[3px] border-b border-[#ebebeb] px-[24px] pb-[16px] pt-[20px]">
          <DialogTitle className="text-[17px] font-semibold leading-[normal] tracking-normal text-foreground">{resultTitle(result)}</DialogTitle>
          <DialogDescription className="text-[13px] leading-[normal] text-zinc-500">Each hire is handled on its own, one failure doesn’t stop the others.</DialogDescription>
        </div>
        <div className="flex max-h-[calc(100vh-260px)] flex-col gap-[12px] overflow-y-auto px-[24px] py-[20px]">
          <ul className="flex flex-col gap-[10px]">{result.outcomes.map((outcome) => <Row key={outcome.employeeId} outcome={outcome} />)}</ul>
          <p className="flex gap-[8px] bg-zinc-100 px-[12px] py-[10px] text-[13px] text-zinc-600"><Info aria-hidden className="mt-[2px] size-[14px] shrink-0" />
            Sent hires show as Requested in Onboarding.{result.notSent > 0 && " Not sent hires stay selected so you can fix and retry them."}</p>
        </div>
        <div className="flex items-center gap-[8px] border-t border-[#ebebeb] bg-zinc-50 px-[24px] py-[14px]">
          <p className="mr-auto text-xs text-zinc-500">{result.notSent > 0 ? `${plural(result.notSent, "request")} left to send` : "All requests sent"}</p>
          <Button type="button" variant="outline" onClick={onClose} className="h-auto border-[#e6e1ee] px-[14px] py-[9px] shadow-none">Close</Button>
          {result.notSent > 0 && (
            <Button type="button" onClick={onRetry} disabled={retrying} className="h-auto bg-[#5b2a86] px-[14px] py-[9px]">
              {retrying ? <Loader2 className="animate-spin" /> : <Send />}Fix and retry {plural(result.notSent, "request")}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
