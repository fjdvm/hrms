"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { confirmEmployeeImport, openEmployeeImport, startEmployeeImport } from "@/app/(hrms)/employee-information/import-actions";
import { MAX_FILE_BYTES, contentTypeFor } from "@/lib/attendance-import/file-messages";
import { EMPLOYEE_IMPORT_MESSAGES } from "@/lib/employee-import/messages";
import type { ImportResult, Preview } from "@/lib/employee-import/service";
import { putWithProgress } from "@/lib/loading-bar/upload";
import { DownloadRejectedRows } from "./download-rejected-rows";
import { ImportEmployeesFileStep } from "./import-employees-file-step";
import { ImportEmployeesPreviewStep, ImportEmployeesResultStep } from "./import-employees-preview-step";

type Step = "file" | "checking" | "preview" | "saving" | "done";
const SUBTITLE: Record<Step, string> = {
  file: "Step 1 of 3 · Choose the file", checking: "Step 1 of 3 · Checking the file", preview: "Step 2 of 3 · Check before creating", saving: "Step 2 of 3 · Creating", done: "Step 3 of 3 · Done",
};
const BUTTON = "h-auto rounded-lg px-[16px] py-[9px] font-medium shadow-none";

/**
 * HR imports Employees in three steps: choose the file (it goes to file-storage, is checked for safety, then read), check the preview,
 * create. Nothing is created before the last button.
 */
export function ImportEmployees() {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>("file");
  const [file, setFile] = useState<File>();
  const [fileId, setFileId] = useState<string>();
  const [preview, setPreview] = useState<Preview>();
  const [result, setResult] = useState<ImportResult>();
  const [error, setError] = useState<string>();
  const reset = () => { setStep("file"); setFile(undefined); setFileId(undefined); setPreview(undefined); setResult(undefined); setError(undefined); };

  const choose = async (picked: File | undefined) => {
    if (!picked) return;
    setError(undefined); setPreview(undefined); setFile(picked);
    const contentType = contentTypeFor(picked.name);
    if (!contentType) return setError(EMPLOYEE_IMPORT_MESSAGES["wrong-type"]);
    if (picked.size < 1 || picked.size > MAX_FILE_BYTES) return setError(EMPLOYEE_IMPORT_MESSAGES["too-large"]);
    setStep("checking");
    try {
      const started = await startEmployeeImport({ fileName: picked.name, size: picked.size });
      if (started.error || !started.fileId || !started.uploadUrl) throw new Error(started.error ?? EMPLOYEE_IMPORT_MESSAGES.unavailable);
      if (!(await putWithProgress(started.uploadUrl, picked, { contentType })).ok) throw new Error("The upload did not finish. Please try again.");
      const opened = await openEmployeeImport(started.fileId);
      if (opened.error || !opened.preview) throw new Error(opened.error ?? EMPLOYEE_IMPORT_MESSAGES.unavailable);
      setFileId(started.fileId); setPreview(opened.preview);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : EMPLOYEE_IMPORT_MESSAGES.unavailable);
    }
    setStep("file");
  };

  const create = async () => {
    if (!fileId) return;
    setError(undefined); setStep("saving");
    const confirmed = await confirmEmployeeImport(fileId);
    if (confirmed.error || !confirmed.result) { setError(confirmed.error ?? EMPLOYEE_IMPORT_MESSAGES.unavailable); return setStep("preview"); }
    setResult(confirmed.result); setStep("done");
  };
  const busy = step === "checking" || step === "saving";

  return (
    <Dialog open={open} onOpenChange={(value) => { if (busy) return; setOpen(value); if (value) reset(); }}>
      <DialogTrigger asChild>
        <Button type="button" className={BUTTON}>Import employees</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-32px)] overflow-y-auto sm:max-w-[620px]">
        <DialogHeader>
          <DialogTitle>Import employees</DialogTitle>
          <DialogDescription>{SUBTITLE[step]}</DialogDescription>
        </DialogHeader>
        {(step === "file" || step === "checking") && <ImportEmployeesFileStep file={file} preview={preview} checking={step === "checking"} onChoose={choose} />}
        {(step === "preview" || step === "saving") && preview && <ImportEmployeesPreviewStep preview={preview} />}
        {step === "done" && result && <ImportEmployeesResultStep result={result} />}
        {step === "checking" && <p role="status" className="text-xs text-zinc-500">Checking the file for safety, then reading it…</p>}
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        <DialogFooter>
          {(step === "file" || step === "checking") && <a href="/api/employees/import-template" download className="mr-auto self-center text-xs font-medium text-[#5b2a86] underline underline-offset-2">Download template</a>}
          {step === "preview" || step === "saving" ? <span className="mr-auto self-center text-xs text-zinc-500">Nothing is created until you confirm</span> : null}
          {step === "done" ? (
            <>
              {result && result.rejectedRows.length > 0 && <DownloadRejectedRows rows={result.rejectedRows} />}
              <Button type="button" onClick={() => setOpen(false)} className="shadow-none">Done</Button>
            </>
          ) : (
            <>
              <Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)} className="shadow-none">Cancel</Button>
              {(step === "preview" || step === "saving") && <Button type="button" variant="outline" disabled={busy} onClick={() => setStep("file")} className="shadow-none">Back</Button>}
              {(step === "file" || step === "checking") && <Button type="button" disabled={!preview || busy} onClick={() => setStep("preview")} className="shadow-none">Continue</Button>}
              {(step === "preview" || step === "saving") && preview && (
                <Button type="button" disabled={busy || preview.ready === 0} onClick={() => void create()} className="shadow-none">
                  {step === "saving" ? "Creating…" : `Create ${preview.ready} ${preview.ready === 1 ? "Employee" : "Employees"}`}
                </Button>
              )}
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
