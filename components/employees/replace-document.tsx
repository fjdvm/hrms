"use client";

import { useRef, useState } from "react";
import { File as FileIcon, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { confirmDocumentReplacement, requestDocumentReplacement } from "@/app/(hrms)/employee-information/[id]/actions";
import { putWithProgress } from "@/lib/loading-bar/upload";
import { REPLACEMENT_ACCEPT, replacementFileProblem } from "@/lib/employee-document-terms";
import type { DocumentType } from "@/lib/offer-documents";

type Props = { employeeId: number; type: DocumentType; label: string; fileName: string | null; employeeName: string };

/** HR uploads a replacement for one document: the new file becomes current and the old one stays on record for Staff only. */
export function ReplaceDocument({ employeeId, type, label, fileName, employeeName }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const reset = () => { setFile(undefined); setError(undefined); setBusy(false); };
  const choose = (picked: File | undefined) => {
    setFile(picked);
    setError(picked ? replacementFileProblem({ filename: picked.name, contentType: picked.type, size: picked.size }) ?? undefined : undefined);
  };
  const submit = async () => {
    if (!file) return setError("Choose the new file.");
    const request = { filename: file.name, contentType: file.type, size: file.size };
    const invalid = replacementFileProblem(request);
    if (invalid) return setError(invalid);
    setBusy(true);
    setError(undefined);
    try {
      const requested = await requestDocumentReplacement(employeeId, type, request);
      if (requested.error || !requested.fileId || !requested.uploadUrl) throw new Error(requested.error ?? "The upload could not start.");
      const put = await putWithProgress(requested.uploadUrl, file, { contentType: file.type });
      if (!put.ok) throw new Error("The upload did not finish.");
      const confirmed = await confirmDocumentReplacement(employeeId, type, requested.fileId);
      if (confirmed.error) throw new Error(confirmed.error);
      setOpen(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The upload failed.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (next) reset(); }}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" aria-label={`Replace ${label}`} className="h-auto rounded-lg px-[10px] py-[5px] text-xs shadow-none">Replace file</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Replace {label}</DialogTitle>
          <DialogDescription>{employeeName} · Employee document</DialogDescription>
        </DialogHeader>
        {fileName && (
          <div className="flex items-center gap-[12px] rounded-lg border border-zinc-200 px-[12px] py-[10px]">
            <FileIcon aria-hidden className="size-4 shrink-0 text-zinc-500" />
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-[13px] font-medium text-zinc-900">{fileName}</span>
              <span className="text-xs text-zinc-500">Current file</span>
            </div>
          </div>
        )}
        <div className="flex flex-col gap-[6px]">
          <label htmlFor="replace-document-file" className="text-[13px] font-medium text-zinc-800">New file <span className="text-destructive">*</span></label>
          <input id="replace-document-file" ref={input} type="file" accept={REPLACEMENT_ACCEPT} onChange={(event) => choose(event.target.files?.[0])}
            className="rounded-lg border border-zinc-200 bg-white px-[12px] py-[9px] text-sm text-zinc-900" />
          <p className="text-xs text-zinc-500">PDF, PNG, JPEG or WebP, up to 10 MB.</p>
        </div>
        <div role="note" className="flex gap-[8px] rounded-lg border border-blue-200 bg-blue-50 px-[14px] py-[12px] text-[13px] text-blue-800">
          <Info aria-hidden className="mt-px size-4 shrink-0" />
          <span>The old file stays on record for staff only, and this change is recorded in the Activity tab.</span>
        </div>
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setOpen(false)} className="shadow-none">Cancel</Button>
          <Button type="button" disabled={busy || !file} onClick={submit} className="shadow-none">{busy ? "Uploading…" : "Replace file"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
