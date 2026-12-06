"use client";

import { useState } from "react";
import { ExternalLink, Eye, File, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { CardTitle } from "@/components/hiring/parts";
import {
  DOCUMENT_FILTERS, DOCUMENT_SORTS, NOT_PROVIDED, formatEmployeeDate, isExpiringSoon, isSubmitted, submittedCount, validUntilLabel, viewDocuments,
  type DocumentFilter, type DocumentSort, type EmployeeDocument,
} from "@/lib/employee-view";
import { DownloadDocumentsButton } from "./download-documents-button";
import { ReplaceDocument } from "./replace-document";
import { replacedNote, type ReplacedFile } from "@/lib/document-replacement";
import { ViewDropdown } from "./view-dropdown";

const IMAGE = /\.(png|jpe?g|gif|webp|bmp|avif)$/i;
const manilaToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });

/**
 * Shows one document inside HRMS. The address is an HRMS route that asks storage for a fresh link each time it is opened,
 * so the view works however long the page has been open. Images show as images; anything else (PDFs) in a frame.
 */
export function DocumentViewButton({ document, compact }: { document: EmployeeDocument; compact?: boolean }) {
  if (!document.viewUrl) {
    // Recorded as submitted (for example, by the demo seed) but with no file in storage: say so rather than offer a dead link.
    if (!isSubmitted(document)) return compact ? null : <span className="w-[72px]" />;
    return <span title="Recorded as submitted, but no file is stored" className={`text-xs text-zinc-500 ${compact ? "" : "w-[72px] text-center"}`}>No file</span>;
  }
  const url = document.viewUrl;
  return (
    <Dialog>
      <DialogTrigger asChild>
        {compact ? (
          <button type="button" aria-label={`View ${document.label}`} className="shrink-0 rounded-md p-1 text-zinc-500 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-ring">
            <Eye className="size-4" />
          </button>
        ) : (
          <button type="button" aria-label={`View ${document.label}`}
            className="flex items-center gap-[6px] rounded-lg border border-[#e6e1ee] px-[12px] py-[6px] text-[13px] font-medium text-[#1f1a2e] hover:bg-zinc-50">
            <Eye className="size-[14px]" />View
          </button>
        )}
      </DialogTrigger>
      <DialogContent showClose={false} overlayClassName="bg-[rgba(18,13,26,0.45)]"
        className="flex h-[calc(100vh-48px)] w-[calc(100vw-32px)] max-w-[1000px] flex-col gap-0 overflow-hidden rounded-2xl border-0 p-0 sm:max-w-[1000px] sm:rounded-2xl sm:p-0 md:max-w-[1000px] lg:max-w-[1000px]">
        <div className="flex items-center gap-[12px] border-b border-[#ebebeb] px-[20px] py-[14px]">
          <div className="flex min-w-0 flex-1 flex-col gap-[2px]">
            <DialogTitle className="truncate text-[16px] font-semibold leading-[normal] tracking-normal">{document.label}</DialogTitle>
            <DialogDescription className="truncate text-[12px] leading-[normal] text-zinc-500">{document.fileName ?? document.hint}</DialogDescription>
          </div>
          <a href={url} target="_blank" rel="noopener noreferrer"
            className="flex items-center gap-[6px] rounded-lg border border-[#e6e1ee] px-[12px] py-[6px] text-[13px] font-medium text-[#1f1a2e] hover:bg-zinc-50">
            <ExternalLink className="size-[14px]" />Open in new tab
          </a>
          <DialogClose aria-label="Close" className="rounded-md p-1 text-zinc-500 hover:text-zinc-900"><X className="size-5" /></DialogClose>
        </div>
        <div className="flex min-h-0 flex-1 items-center justify-center bg-zinc-100">
          {IMAGE.test(document.fileName ?? "")
            // eslint-disable-next-line @next/next/no-img-element -- a private, short-lived storage link; next/image cannot optimise it.
            ? <img src={url} alt={document.label} className="max-h-full max-w-full object-contain" />
            : <iframe src={url} title={document.label} className="size-full border-0 bg-white" />}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** The Documents tab: the seven, with upload date and validity spelled out, filtered and sorted in the browser. */
export function DocumentsTable({ employeeId, employeeName, documents, canReplace, history }: { employeeId: number; employeeName: string; documents: EmployeeDocument[]; canReplace: boolean; history: ReplacedFile[] }) {
  const [filter, setFilter] = useState<DocumentFilter>("All");
  const [sort, setSort] = useState<DocumentSort>("default");
  const today = manilaToday();
  const shown = viewDocuments(documents, filter, sort, today);
  const count = (f: DocumentFilter) => viewDocuments(documents, f, "default", today).length;
  return (
    <Card className="flex flex-col gap-[6px] rounded-xl px-[20px] py-[18px] shadow-none" aria-label="Pre-employment documents">
      <CardTitle aside={<span className="text-[13px] font-semibold text-zinc-500">{submittedCount(documents)} of {documents.length}</span>}>Pre-employment documents</CardTitle>
      <div className="flex flex-wrap items-center gap-[12px] py-[6px]">
        <ViewDropdown label="Show" ariaLabel="Filter documents" value={filter} onChoose={setFilter}
          options={DOCUMENT_FILTERS.map((f) => ({ value: f, label: f, count: count(f) }))} />
        <ViewDropdown label="Sort" ariaLabel="Sort documents" value={sort} onChoose={setSort}
          options={DOCUMENT_SORTS.map(({ value, label }) => ({ value, label }))} />
      </div>
      {shown.length === 0 ? <p className="py-[12px] text-sm text-zinc-500">No documents match this filter.</p> : (
        <ul className="flex flex-col">
          {shown.map((document) => (
            <li key={document.type} className="flex flex-wrap items-center gap-x-[16px] gap-y-[4px] border-b border-[#efebf4] py-[10px] last:border-b-0">
              <File aria-hidden className="size-4 shrink-0 text-zinc-500" />
              <div className="flex min-w-[180px] flex-1 flex-col gap-px">
                <span className="text-sm font-medium text-zinc-900">{document.label}</span>
                <span className="truncate text-xs text-zinc-500">{document.fileName ?? document.hint}</span>
              </div>
              <span className="w-[140px] text-sm text-[#1f1a2e]">{isSubmitted(document) ? `Uploaded ${formatEmployeeDate(document.uploadedAt)}` : NOT_PROVIDED}</span>
              <span className={`w-[170px] text-sm ${isExpiringSoon(document, today) ? "font-medium text-amber-700" : "text-zinc-500"}`}>
                {document.validUntil ? validUntilLabel(document.validUntil) : ""}
              </span>
              {isSubmitted(document) ? <Badge variant="success">Submitted</Badge> : <Badge variant="warning">Missing</Badge>}
              <DocumentViewButton document={document} />
              {canReplace && <ReplaceDocument employeeId={employeeId} type={document.type} label={document.label} fileName={document.fileName} employeeName={employeeName} />}
              {history.some((file) => file.type === document.type) && (
                <ul aria-label={`Earlier ${document.label} files, staff only`} className="basis-full pl-[32px] text-xs text-zinc-500">
                  {history.filter((file) => file.type === document.type).map((file) => (
                    <li key={file.id}>Earlier file: {file.fileName ?? "unnamed"} · {replacedNote(file.replacedBy)} {formatEmployeeDate(file.replacedAt.toLocaleDateString("en-CA", { timeZone: "Asia/Manila" }))} · staff only</li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-[8px]"><DownloadDocumentsButton employeeId={employeeId} hasSubmitted={submittedCount(documents) > 0} /></div>
    </Card>
  );
}
