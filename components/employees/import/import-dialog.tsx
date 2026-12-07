"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { openEmployeeImport, previewEmployeeImport, saveEmployeeImport, startEmployeeImport } from "@/app/(hrms)/employee-information/import-actions";
import { FILE_MESSAGES, MAX_FILE_BYTES, contentTypeFor } from "@/lib/attendance-import/file-messages";
import type { EmployeeMapping } from "@/lib/employee-import/columns";
import { IMPORT_MESSAGES } from "@/lib/employee-import/messages";
import type { ColumnsStep, ImportResult, Preview } from "@/lib/employee-import/service";
import { putWithProgress } from "@/lib/loading-bar/upload";
import { ImportFileStep } from "./file-step";
import { ImportMapStep, mappingFromUses, usesFromMapping, type ColumnUses } from "./map-step";
import { BUTTON, DIALOG_CLASS } from "./parts";
import { ImportPreviewStep } from "./preview-step";
import { ImportResultStep, downloadRejectedRows } from "./result-step";

type Step = "file" | "checking" | "map" | "preview" | "saving" | "done";
const SUBTITLE: Record<Step, string> = {
  file: "Step 1 of 4 · Choose the file", checking: "Step 1 of 4 · Checking the file",
  map: "Step 2 of 4 · Match the columns (shown when the headings differ from the template)",
  preview: "Step 3 of 4 · Check before creating", saving: "Step 3 of 4 · Creating", done: "Step 4 of 4 · Done",
};
const matched = (mapping: EmployeeMapping) => Object.values(mapping).filter((column) => column !== null).length;

/**
 * HR imports existing employees in four steps: choose the file (it goes to file-storage, is checked for safety, then read), match the
 * columns when the headings differ from the template, check the preview, create. Nothing is created before the last button.
 */
export function ImportEmployees() {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>("file");
  const [file, setFile] = useState<File>();
  const [fileId, setFileId] = useState<string>();
  const [preview, setPreview] = useState<Preview>();
  const [applied, setApplied] = useState<EmployeeMapping>();
  const [columns, setColumns] = useState<ColumnsStep>();
  const [uses, setUses] = useState<ColumnUses>([]);
  const [remember, setRemember] = useState(true);
  const [result, setResult] = useState<ImportResult>();
  const [error, setError] = useState<string>();
  const reset = () => { setStep("file"); setFile(undefined); setFileId(undefined); setPreview(undefined); setApplied(undefined); setColumns(undefined); setUses([]); setRemember(true); setResult(undefined); setError(undefined); };

  const choose = async (picked: File | undefined) => {
    if (!picked) return;
    setError(undefined); setPreview(undefined); setColumns(undefined); setApplied(undefined); setFile(picked);
    const contentType = contentTypeFor(picked.name);
    if (!contentType) return setError(FILE_MESSAGES["wrong-type"]);
    if (picked.size < 1 || picked.size > MAX_FILE_BYTES) return setError(FILE_MESSAGES["too-large"]);
    setStep("checking");
    try {
      const started = await startEmployeeImport({ fileName: picked.name, size: picked.size });
      if (started.error || !started.fileId || !started.uploadUrl) throw new Error(started.error ?? IMPORT_MESSAGES.unavailable);
      if (!(await putWithProgress(started.uploadUrl, picked, { contentType })).ok) throw new Error("The upload did not finish. Please try again.");
      const opened = await openEmployeeImport(started.fileId);
      if (opened.error || !opened.opened) throw new Error(opened.error ?? IMPORT_MESSAGES.unavailable);
      setFileId(started.fileId);
      if (opened.opened.kind === "columns") {
        const { columns: found } = opened.opened;
        setColumns(found); setUses(usesFromMapping(found.headers.length, found.mapping)); setRemember(true);
        return setStep("map");
      }
      setPreview(opened.opened.preview); setApplied(opened.opened.mapping);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : IMPORT_MESSAGES.unavailable);
    }
    setStep("file");
  };

  const mapping = columns ? mappingFromUses(uses) ?? undefined : applied;
  /** The preview through the chosen columns (after the map step), or the one already read (a template file). */
  const toPreview = async () => {
    if (!fileId || !mapping) return;
    if (!columns) return setStep("preview");
    setError(undefined); setStep("checking");
    const next = await previewEmployeeImport(fileId, mapping);
    if (next.error || !next.preview) { setError(next.error ?? IMPORT_MESSAGES.unavailable); return setStep("map"); }
    setPreview(next.preview); setStep("preview");
  };
  const save = async () => {
    if (!fileId || !mapping) return;
    setError(undefined); setStep("saving");
    const saved = await saveEmployeeImport(fileId, mapping, columns ? remember : false);
    if (saved.error || !saved.result) { setError(saved.error ?? IMPORT_MESSAGES.unavailable); return setStep("preview"); }
    setResult(saved.result); setStep("done");
  };
  const busy = step === "checking" || step === "saving";

  return (
    <Dialog open={open} onOpenChange={(value) => { if (busy) return; setOpen(value); if (value) reset(); }}>
      <DialogTrigger asChild>
        <Button type="button" className="h-auto rounded-lg bg-[#5b2182] px-[16px] py-[9px] font-medium shadow-none hover:bg-[#4a1b6a]">Import employees</Button>
      </DialogTrigger>
      <DialogContent className={DIALOG_CLASS}>
        <DialogHeader>
          <DialogTitle>Import employees</DialogTitle>
          <DialogDescription>{SUBTITLE[step]}</DialogDescription>
        </DialogHeader>
        {(step === "file" || (step === "checking" && !columns)) && <ImportFileStep file={file} preview={preview} columnsMatched={applied && matched(applied)} checking={step === "checking"} onChoose={choose} />}
        {(step === "map" || (step === "checking" && columns)) && columns && <ImportMapStep columns={columns} uses={uses} remember={remember} onRemember={setRemember} onUse={(column, use) => setUses(uses.map((current, index) => (index === column ? use : current)))} />}
        {(step === "preview" || step === "saving") && preview && <ImportPreviewStep preview={preview} />}
        {step === "done" && result && <ImportResultStep result={result} />}
        {step === "checking" && <p role="status" className="text-xs text-zinc-500">Checking the file for safety, then reading it…</p>}
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        <DialogFooter>
          {step === "file" || step === "checking" || step === "map" ? <Link href="/api/employees/import/template" prefetch={false} download className="mr-auto self-center text-xs text-[#5b2a86] underline">Download template</Link> : null}
          {step === "preview" || step === "saving" ? <span className="mr-auto self-center text-xs text-zinc-500">Nothing is created until you confirm</span> : null}
          {step === "done" ? <span className="mr-auto self-center text-xs text-zinc-500">Created just now</span> : null}
          {step === "done" && result ? (
            <>
              {result.rejectedFile && <Button type="button" variant="outline" onClick={() => downloadRejectedRows(result.rejectedFile!)} className={BUTTON}>Download rejected rows</Button>}
              <Button type="button" onClick={() => setOpen(false)} className={BUTTON}>Done</Button>
            </>
          ) : (
            <>
              <Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)} className={BUTTON}>Cancel</Button>
              {(step === "preview" || step === "saving") && <Button type="button" variant="outline" disabled={busy} onClick={() => setStep(columns ? "map" : "file")} className={BUTTON}>Back</Button>}
              {step === "map" && <Button type="button" disabled={!mappingFromUses(uses)} onClick={() => void toPreview()} className={BUTTON}>Continue</Button>}
              {step === "file" || (step === "checking" && !columns) ? <Button type="button" disabled={!preview || busy} onClick={() => void toPreview()} className={BUTTON}>Continue</Button> : null}
              {(step === "preview" || step === "saving") && preview && (
                <Button type="button" disabled={busy || preview.ready === 0} onClick={() => void save()} className={BUTTON}>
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
