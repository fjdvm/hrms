import { FileText } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { CardTitle } from "@/components/hiring/parts";
import { CancelNewFileRequest, RequestNewFile } from "@/components/hiring/request-new-file";
import { isReplacementOverdue, reasonText, replacedNote } from "@/lib/document-replacement";
import { isDocumentOverdue, type DocumentStatus } from "@/lib/offer-documents";
import { formatShortDate } from "@/lib/offer-view";
import type { OfferChecklist } from "@/lib/offers";
import { cn } from "@/lib/utils";

const BADGE = { Submitted: "success", Requested: "info", "Not requested": "secondary" } as const satisfies Record<DocumentStatus, string>;

/** The seven Pre-employment Documents: what is Submitted, what was Requested (and whether it is overdue) and what was not asked yet. */
export function OfferDocuments({ checklist, today, offerId, applicantName }: { checklist: OfferChecklist; today: string; offerId: number; applicantName: string }) {
  const { items, submitted, total, replacements, history } = checklist;
  const complete = submitted === total;
  return (
    <Card className="flex flex-col gap-[14px] rounded-xl px-[20px] py-[18px] shadow-none">
      <CardTitle aside={<span className={cn("text-sm font-medium", complete ? "text-badge-success-foreground" : "text-zinc-500")}>{submitted} of {total} submitted</span>}>Pre-employment documents</CardTitle>
      <div role="progressbar" aria-label="Documents submitted" aria-valuemin={0} aria-valuemax={total} aria-valuenow={submitted} className="h-[6px] overflow-hidden rounded-full bg-zinc-100">
        <div className={cn("h-full rounded-full", complete ? "bg-badge-success-foreground" : "bg-primary")} style={{ width: `${(submitted / total) * 100}%` }} />
      </div>
      <ul aria-label="Pre-employment documents" className="flex flex-col">
        {items.map((item) => {
          const overdue = isDocumentOverdue(item.status, item.dueDate, today);
          const detail = item.status === "Submitted" ? (item.source === "application" ? "From application" : "Uploaded")
            : item.status === "Requested" ? (item.dueDate ? `Due ${formatShortDate(item.dueDate)}` : "Requested") : item.hint;
          const open = replacements.find((request) => request.type === item.type && request.status === "open");
          const resubmitted = replacements.find((request) => request.type === item.type && request.status === "resubmitted");
          const replaced = history.filter((file) => file.type === item.type);
          return (
            <li key={item.type} className="flex flex-wrap items-center gap-[12px] border-b border-border-subtle py-[10px] last:border-b-0">
              <FileText aria-hidden className="size-[18px] shrink-0 text-zinc-500" />
              <div className="flex min-w-0 flex-1 flex-col gap-px">
                {item.file?.downloadUrl
                  ? <a href={item.file.downloadUrl} target="_blank" rel="noreferrer" className="w-fit text-sm font-medium text-primary hover:underline">{item.label}</a>
                  : <span className="text-sm font-medium text-zinc-900">{item.label}</span>}
                <span className="text-xs text-zinc-500">{detail}{overdue && <span className="font-medium text-destructive"> · overdue</span>}</span>
              </div>
              <Badge variant={BADGE[item.status]}>{item.status}</Badge>
              {open ? <CancelNewFileRequest offerId={offerId} requestId={open.id} label={item.label} />
                : checklist.canReplace && item.status === "Submitted" && item.file
                  && <RequestNewFile offerId={offerId} type={item.type} label={item.label} fileName={item.file.name} fromApplication={item.source === "application"} applicantName={applicantName} today={today} />}
              {open && (
                <p className="basis-full pl-[30px] text-xs text-zinc-600">
                  New file requested · {reasonText(open.reason, open.reasonDetail)} · due {formatShortDate(open.dueDate)}
                  {isReplacementOverdue(open, today) && <span className="font-medium text-destructive"> · overdue</span>}
                </p>
              )}
              {!open && !resubmitted && replaced.length > 0 && (
                <p className="basis-full pl-[30px] text-xs text-zinc-600">{replacedNote(replaced[0].replacedBy)} {formatShortDate(replaced[0].replacedAt)}</p>
              )}
              {!open && resubmitted?.resolvedAt && (
                <p className="basis-full pl-[30px] text-xs text-zinc-600">Resubmitted {formatShortDate(resubmitted.resolvedAt)}</p>
              )}
              {replaced.length > 0 && (
                <ul aria-label={`Earlier ${item.label} files, staff only`} className="basis-full pl-[30px] text-xs text-zinc-500">
                  {replaced.map((file) => <li key={file.id}>Earlier file: {file.fileName ?? "unnamed"} · {replacedNote(file.replacedBy)} {formatShortDate(file.replacedAt)} · staff only</li>)}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
