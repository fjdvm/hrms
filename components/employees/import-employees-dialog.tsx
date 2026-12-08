"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { confirmEmployeeImport, openEmployeeImport, previewEmployeeImport, startEmployeeImport } from "@/app/(hrms)/employee-information/import-actions";
import { MAX_FILE_BYTES, contentTypeFor } from "@/lib/attendance-import/file-messages";
import { EMPLOYEE_IMPORT_MESSAGES } from "@/lib/employee-import/messages";
import { EMPLOYEE_USES, mappingFromUses, usesFromMapping, type EmployeeMapping } from "@/lib/employee-import/mapping";
import type { ColumnsStep, ImportResult, Preview } from "@/lib/employee-import/service";
import { putWithProgress } from "@/lib/loading-bar/upload";
import { ImportMapStep } from "@/components/attendance/import-map-step";
import { DownloadRejectedRows } from "./download-rejected-rows";
import { ImportEmployeesFileStep } from "./import-employees-file-step";
import { ImportEmployeesPreviewStep, ImportEmployeesResultStep } from "./import-employees-preview-step";

type Step = "file" | "checking" | "map" | "preview" | "saving" | "done";
const MAP_NOTE = "The Employee template skips this step. Required columns are marked *; any column you leave as Ignore is not read. Rows with a problem are rejected in the preview, never silently fixed.";
/** The subtitle: three steps for the template, four when the columns have to be mapped first. */
function subtitle(step: Step, mapped: boolean): string {
  const total = mapped ? 4 : 3, at = (n: number) => (mapped && n > 1 ? n + 1 : n);
  const label = { file: [1, "Choose the file"], checking: [1, "Checking the file"], map: [2, "Match the columns (shown for files that are not the template)"], preview: [2, "Check before creating"], saving: [2, "Creating"], done: [3, "Done"] }[step] as [number, string];
  return `Step ${step === "map" ? 2 : at(label[0])} of ${total} · ${label[1]}`;
}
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
  const [columns, setColumns] = useState<ColumnsStep>();
  const [uses, setUses] = useState<string[]>([]);
  const [remember, setRemember] = useState(true);
  const [applied, setApplied] = useState<EmployeeMapping>();
  const [error, setError] = useState<string>();
  const reset = () => { setStep("file"); setFile(undefined); setFileId(undefined); setPreview(undefined); setResult(undefined); setColumns(undefined); setUses([]); setRemember(true); setApplied(undefined); setError(undefined); };
  /** The mapping to send with every later call: HR's picks for a file that is not the template, or the remembered one that was applied. */
  const mapping = columns ? mappingFromUses(uses) ?? undefined : applied;

  const choose = async (picked: File | undefined) => {
    if (!picked) return;
    setError(undefined); setPreview(undefined); setColumns(undefined); setApplied(undefined); setFile(picked);
    const contentType = contentTypeFor(picked.name);
    if (!contentType) return setError(EMPLOYEE_IMPORT_MESSAGES["wrong-type"]);
    if (picked.size < 1 || picked.size > MAX_FILE_BYTES) return setError(EMPLOYEE_IMPORT_MESSAGES["too-large"]);
    setStep("checking");
    try {
      const started = await startEmployeeImport({ fileName: picked.name, size: picked.size });
      if (started.error || !started.fileId || !started.uploadUrl) throw new Error(started.error ?? EMPLOYEE_IMPORT_MESSAGES.unavailable);
      if (!(await putWithProgress(started.uploadUrl, picked, { contentType })).ok) throw new Error("The upload did not finish. Please try again.");
      const opened = await openEmployeeImport(started.fileId);
      if (opened.error || !opened.opened) throw new Error(opened.error ?? EMPLOYEE_IMPORT_MESSAGES.unavailable);
      setFileId(started.fileId);
      if (opened.opened.kind === "columns") {
        const { columns: found } = opened.opened;
        setColumns(found); setUses(usesFromMapping(found.headers.length, found.mapping)); setRemember(true);
        return setStep("map");
      }
      setPreview(opened.opened.preview); setApplied(opened.opened.mapping);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : EMPLOYEE_IMPORT_MESSAGES.unavailable);
    }
    setStep("file");
  };

  /** After the columns are mapped: read the file through them and show the preview. */
  const check = async () => {
    if (!fileId || !mapping) return;
    setError(undefined); setStep("checking");
    const checked = await previewEmployeeImport(fileId, mapping);
    if (checked.error || !checked.preview) { setError(checked.error ?? EMPLOYEE_IMPORT_MESSAGES.unavailable); return setStep("map"); }
    setPreview(checked.preview); setStep("preview");
  };

  const create = async () => {
    if (!fileId) return;
    setError(undefined); setStep("saving");
    const confirmed = await confirmEmployeeImport(fileId, mapping, columns ? remember : false);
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
          <DialogDescription>{subtitle(step, columns !== undefined || applied !== undefined)}</DialogDescription>
        </DialogHeader>
        {step === "map" && columns && (
          <ImportMapStep columns={columns} uses={uses} remember={remember} onRemember={setRemember} choices={EMPLOYEE_USES} note={MAP_NOTE}
            onUse={(column, use) => setUses(uses.map((current, index) => (index === column ? use : current)))} />
        )}
        {(step === "file" || (step === "checking" && !columns)) && <ImportEmployeesFileStep file={file} preview={preview} checking={step === "checking"} onChoose={choose} />}
        {(step === "preview" || step === "saving") && preview && <ImportEmployeesPreviewStep preview={preview} />}
        {step === "done" && result && <ImportEmployeesResultStep result={result} />}
        {step === "checking" && !columns && <p role="status" className="text-xs text-zinc-500">Checking the file for safety, then reading it…</p>}
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        <DialogFooter>
          {(step === "file" || (step === "checking" && !columns)) && <a href="/api/employees/import-template" download className="mr-auto self-center text-xs font-medium text-[#5b2a86] underline underline-offset-2">Download template</a>}
          {step === "preview" || step === "saving" ? <span className="mr-auto self-center text-xs text-zinc-500">Nothing is created until you confirm</span> : null}
          {step === "done" ? (
            <>
              {result && result.rejectedRows.length > 0 && <DownloadRejectedRows rows={result.rejectedRows} />}
              <Button type="button" onClick={() => setOpen(false)} className="shadow-none">Done</Button>
            </>
          ) : (
            <>
              <Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)} className="shadow-none">Cancel</Button>
              {(step === "preview" || step === "saving") && <Button type="button" variant="outline" disabled={busy} onClick={() => setStep(columns ? "map" : "file")} className="shadow-none">Back</Button>}
              {(step === "map" || (step === "checking" && columns)) && <Button type="button" variant="outline" disabled={busy} onClick={() => { setColumns(undefined); setStep("file"); }} className="shadow-none">Back</Button>}
              {(step === "map" || (step === "checking" && columns)) && <Button type="button" disabled={!mapping || busy} onClick={() => void check()} className="shadow-none">Continue</Button>}
              {(step === "file" || (step === "checking" && !columns)) && <Button type="button" disabled={!preview || busy} onClick={() => setStep("preview")} className="shadow-none">Continue</Button>}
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
