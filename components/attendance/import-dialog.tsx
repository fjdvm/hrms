"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { openAttendanceImport, previewAttendanceImport, saveAttendanceImport, startAttendanceImport } from "@/app/(hrms)/attendance/actions";
import { FILE_MESSAGES, MAX_FILE_BYTES, contentTypeFor } from "@/lib/attendance-import/file-messages";
import type { Mapping } from "@/lib/attendance-import/column-mapping";
import type { ColumnsStep, Review, SavedSummary } from "@/lib/attendance-import/service";
import { putWithProgress } from "@/lib/loading-bar/upload";
import { ImportFileStep } from "./import-file-step";
import { ImportMapStep, mappingFromUses, usesFromMapping, type ColumnUses } from "./import-map-step";
import { ImportLinkStep, suggestedPicks, type LinkPicks } from "./import-link-step";
import { ImportPreviewStep } from "./import-preview-step";

type Step = "file" | "checking" | "map" | "link" | "preview" | "saving" | "done";
const SUBTITLE: Record<Step, string> = {
  file: "Step 1 of 4 · Choose the file", checking: "Step 2 of 4 · Checking the file", map: "Step 2 of 4 · Match the columns (shown for files that are not a scanner export)", link: "Step 3 of 4 · Link Biometric IDs",
  preview: "Step 4 of 4 · Check before importing", saving: "Step 4 of 4 · Importing", done: "Done",
};
const BUTTON = "h-auto rounded-lg px-[16px] py-[9px] font-medium shadow-none";

/**
 * HR imports the scanner's report in four steps: choose the file (it goes to file-storage, is checked for safety, then read), link any
 * Biometric ID the system does not know yet, check the preview, import. Nothing is saved before the last button.
 */
export function ImportAttendance() {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>("file");
  const [file, setFile] = useState<File>();
  const [fileId, setFileId] = useState<string>();
  const [review, setReview] = useState<Review>();
  const [picks, setPicks] = useState<LinkPicks>({});
  const [skip, setSkip] = useState(false);
  const [columns, setColumns] = useState<ColumnsStep>();
  const [uses, setUses] = useState<ColumnUses[]>([]);
  const [remember, setRemember] = useState(true);
  const [applied, setApplied] = useState<Mapping>();
  const [saved, setSaved] = useState<SavedSummary>();
  const [error, setError] = useState<string>();
  const reset = () => { setStep("file"); setFile(undefined); setFileId(undefined); setReview(undefined); setPicks({}); setSkip(false); setSaved(undefined); setColumns(undefined); setUses([]); setRemember(true); setApplied(undefined); setError(undefined); };

  const choose = async (picked: File | undefined) => {
    if (!picked) return;
    setError(undefined); setReview(undefined); setColumns(undefined); setApplied(undefined); setFile(picked);
    const contentType = contentTypeFor(picked.name);
    if (!contentType) return setError(FILE_MESSAGES["wrong-type"]);
    if (picked.size < 1 || picked.size > MAX_FILE_BYTES) return setError(FILE_MESSAGES["too-large"]);
    setStep("checking");
    try {
      const started = await startAttendanceImport({ fileName: picked.name, size: picked.size });
      if (started.error || !started.fileId || !started.uploadUrl) throw new Error(started.error ?? FILE_MESSAGES.unavailable);
      if (!(await putWithProgress(started.uploadUrl, picked, { contentType })).ok) throw new Error("The upload did not finish. Please try again.");
      const opened = await openAttendanceImport(started.fileId);
      if (opened.error || !opened.opened) throw new Error(opened.error ?? FILE_MESSAGES.unavailable);
      setFileId(started.fileId);
      if (opened.opened.kind === "columns") {
        const { columns: found } = opened.opened;
        setColumns(found); setUses(usesFromMapping(found.headers.length, found.mapping)); setRemember(true);
        return setStep("map");
      }
      setReview(opened.opened.review); setApplied(opened.opened.mapping); setPicks(suggestedPicks(opened.opened.review.unlinked));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : FILE_MESSAGES.unavailable);
    }
    setStep("file");
  };

  const decisions = () => ({
    links: Object.entries(picks).filter(([, employeeId]) => employeeId).map(([deviceId, employeeId]) => ({ deviceId, employeeId: Number(employeeId) })),
    skipUnlinked: skip,
  });
  const chosen = Object.values(picks).filter(Boolean).length;
  const unresolved = (review?.unlinked.length ?? 0) - chosen;
  const hasLinkStep = (review?.unlinked.length ?? 0) > 0;
  const mapping = columns ? mappingFromUses(uses) ?? undefined : applied;
  const before = columns ? "map" : "file";

  const toPreview = async () => {
    if (!fileId) return;
    setError(undefined); setStep("checking");
    const result = await previewAttendanceImport(fileId, decisions(), mapping);
    if (result.error || !result.review) { setError(result.error ?? FILE_MESSAGES.unavailable); return setStep(hasLinkStep ? "link" : before); }
    setReview(result.review); setStep("preview");
  };
  /** After the columns are mapped: read the file through them, then link any unknown ID or go straight to the check. */
  const afterMapping = async () => {
    if (!fileId || !mapping) return;
    setError(undefined); setStep("checking");
    const result = await previewAttendanceImport(fileId, { links: [], skipUnlinked: false }, mapping);
    if (result.error || !result.review) { setError(result.error ?? FILE_MESSAGES.unavailable); return setStep("map"); }
    setReview(result.review); setPicks(suggestedPicks(result.review.unlinked)); setSkip(false);
    setStep(result.review.unlinked.length > 0 ? "link" : "preview");
  };
  const save = async () => {
    if (!fileId || !file) return;
    setError(undefined); setStep("saving");
    const result = await saveAttendanceImport(fileId, file.name, decisions(), mapping, columns ? remember : false);
    if (result.error || !result.saved) { setError(result.error ?? FILE_MESSAGES.unavailable); return setStep("preview"); }
    setSaved(result.saved); setStep("done");
  };
  const next = () => (hasLinkStep ? setStep("link") : void toPreview());
  const busy = step === "checking" || step === "saving";

  return (
    <Dialog open={open} onOpenChange={(value) => { if (busy) return; setOpen(value); if (value) reset(); }}>
      <DialogTrigger asChild>
        <Button type="button" className={BUTTON}>Import attendance</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-32px)] overflow-y-auto sm:max-w-[620px]">
        <DialogHeader>
          <DialogTitle>Import attendance</DialogTitle>
          <DialogDescription>{SUBTITLE[step]}</DialogDescription>
        </DialogHeader>
        {step === "map" && columns && <ImportMapStep columns={columns} uses={uses} remember={remember} onRemember={setRemember} onUse={(column, use) => setUses(uses.map((current, index) => (index === column ? use : current)))} />}
        {(step === "file" || step === "checking") && <ImportFileStep file={file} review={review} checking={step === "checking"} onChoose={choose} />}
        {step === "link" && review && <ImportLinkStep linked={review.linked} people={review.people} unlinked={review.unlinked} picks={picks} skip={skip} onSkip={setSkip} onPick={(deviceId, employeeId) => setPicks({ ...picks, [deviceId]: employeeId })} />}
        {(step === "preview" || step === "saving") && review && <ImportPreviewStep review={review} />}
        {step === "done" && saved && (
          <p role="status" className="text-sm text-[#18181b]">
            Imported {saved.usable} {saved.usable === 1 ? "row" : "rows"}{saved.replaced > 0 ? `, replacing ${saved.replaced}` : ""}. {saved.rejected} left out. Performance now reads them.
          </p>
        )}
        {step === "checking" && <p role="status" className="text-xs text-zinc-500">Checking the file for safety, then reading it…</p>}
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        <DialogFooter>
          {step === "preview" || step === "saving" ? <span className="mr-auto self-center text-xs text-zinc-500">Nothing is saved until you import</span> : null}
          {step === "done" ? <Button type="button" onClick={() => setOpen(false)} className="shadow-none">Close</Button> : (
            <>
              <Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)} className="shadow-none">Cancel</Button>
              {(step === "link" || step === "preview" || step === "saving") && (
                <Button type="button" variant="outline" disabled={busy} onClick={() => setStep(step === "link" || !hasLinkStep ? before : "link")} className="shadow-none">Back</Button>
              )}
              {step === "map" && <Button type="button" disabled={!mappingFromUses(uses)} onClick={() => void afterMapping()} className="shadow-none">Continue</Button>}
              {step === "file" || step === "checking" ? <Button type="button" disabled={!review || busy} onClick={next} className="shadow-none">Continue</Button> : null}
              {step === "link" && <Button type="button" disabled={busy || (unresolved > 0 && !skip)} onClick={() => void toPreview()} className="shadow-none">{chosen > 0 ? `Link ${chosen} and continue` : "Continue"}</Button>}
              {(step === "preview" || step === "saving") && review && <Button type="button" disabled={busy || review.usable === 0} onClick={() => void save()} className="shadow-none">{step === "saving" ? "Importing…" : `Import ${review.usable} ${review.usable === 1 ? "row" : "rows"}`}</Button>}
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
