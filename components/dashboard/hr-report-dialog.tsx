"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { beginSignatureUpload, commitSignature, deleteSignature, prepareHrReport, savedSignature } from "@/app/(hrms)/dashboard/report-actions";
import { HrReportSheet, REPORT_PRINT_CSS } from "@/components/dashboard/hr-report-sheet";
import { SignaturePad } from "@/components/dashboard/signature-pad";
import { CERTIFICATION, notesFor } from "@/lib/hr-report/notes";
import type { HrReport } from "@/lib/hr-report/types";
import { putWithProgress } from "@/lib/loading-bar/upload";

type Format = "pdf" | "xlsx" | "csv";
const FORMATS: { value: Format; label: string; hint: string }[] = [
  { value: "pdf", label: "PDF (signed, print)", hint: "Opens the print dialog; choose Save as PDF there." },
  { value: "xlsx", label: "Excel (.xlsx)", hint: "The same sections on one sheet." },
  { value: "csv", label: "CSV", hint: "The hiring cards only." },
];
const BUTTON = "h-auto rounded-lg px-[16px] py-[9px] font-medium shadow-none";
const FAILED = "The report could not be made. Nothing was exported. Please try again in a moment.";

type Props = {
  /** The Dashboard Range in the page's query form, for example `range=year-to-date`. */
  query: string;
  range: { id: string; start: string; end: string; label: string };
  /** The Staff member's name, printed as Prepared by. */
  staffName: string;
  /** The Modules whose sections this Staff member gets, for the notes they read before signing. */
  modules: string[];
};

/** Choose a format and export the HR Report for the Dashboard Range. The PDF needs a signature and a certification; Excel and CSV download at once. */
export function HrReportDialog({ query, range, staffName, modules }: Props) {
  const [open, setOpen] = useState(false);
  const [format, setFormat] = useState<Format>("pdf");
  const [signature, setSignature] = useState<string | null>(null);
  const [fresh, setFresh] = useState(false);
  const [saved, setSaved] = useState<string | null | undefined>(undefined);
  const [saveForNext, setSaveForNext] = useState(false);
  const [certified, setCertified] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [printing, setPrinting] = useState<{ report: HrReport; signature: string } | null>(null);

  // The report sits in the page only while it prints, then goes.
  useEffect(() => {
    if (!printing) return;
    const previous = document.title;
    document.title = `hr-report_${printing.report.range.start}_to_${printing.report.range.end}`;
    const done = () => { document.title = previous; setPrinting(null); };
    window.addEventListener("afterprint", done, { once: true });
    // Print once the signature image (a data URL, or the Saved signature's address) has loaded, so it is never blank on the page.
    let cancelled = false;
    const images = [...document.querySelectorAll<HTMLImageElement>("#hr-report-print-root img")];
    void Promise.all(images.map((image) => image.decode().catch(() => undefined))).then(() => { if (!cancelled) window.print(); });
    return () => { cancelled = true; window.removeEventListener("afterprint", done); };
  }, [printing]);

  const opened = async (value: boolean) => {
    if (busy) return;
    setOpen(value);
    if (!value) return;
    setFormat("pdf"); setSignature(null); setFresh(false); setSaveForNext(false); setCertified(false); setError(undefined); setSaved(undefined);
    const result = await savedSignature();
    setSaved(result.error ? null : result.url ?? null);
  };

  const sign = (value: string | null) => { setSignature(value); setFresh(value !== null); setCertified(false); };
  const useSaved = () => { if (saved) { setSignature(saved); setFresh(false); setCertified(false); } };

  async function saveSignature(): Promise<boolean> {
    const blob = await (await fetch(signature!)).blob();
    const begun = await beginSignatureUpload(blob.type, blob.size);
    if (begun.error || !begun.fileId || !begun.uploadUrl) { setError(begun.error ?? FAILED); return false; }
    if (!(await putWithProgress(begun.uploadUrl, blob, { contentType: blob.type })).ok) { setError("The signature could not be saved. Nothing was exported."); return false; }
    const committed = await commitSignature(begun.fileId);
    if (committed.error) { setError(committed.error); return false; }
    return true;
  }

  async function exportPdf() {
    if (!signature) return;
    setBusy(true); setError(undefined);
    try {
      if (saveForNext && fresh && !(await saveSignature())) return;
      const result = await prepareHrReport(Object.fromEntries(new URLSearchParams(query)), true);
      if (result.error || !result.report) { setError(result.error ?? FAILED); return; }
      setPrinting({ report: result.report, signature });
      setOpen(false);
    } catch {
      setError(FAILED);
    } finally {
      setBusy(false);
    }
  }

  async function exportFile() {
    setBusy(true); setError(undefined);
    try {
      const response = await fetch(`/api/dashboard/export?${query}&format=${format}`, { cache: "no-store" });
      if (!response.ok) throw new Error(FAILED);
      const name = /filename="([^"]+)"/.exec(response.headers.get("Content-Disposition") ?? "")?.[1] ?? `hr-report.${format}`;
      const url = URL.createObjectURL(await response.blob());
      const link = Object.assign(document.createElement("a"), { href: url, download: name });
      document.body.append(link); link.click(); link.remove(); URL.revokeObjectURL(url);
      setOpen(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : FAILED);
    } finally {
      setBusy(false);
    }
  }

  const pdf = format === "pdf";
  const ready = pdf ? signature !== null && certified : true;
  return (
    <>
      <style>{REPORT_PRINT_CSS}</style>
      <Dialog open={open} onOpenChange={(value) => void opened(value)}>
        <DialogTrigger asChild>
          <Button type="button" variant="outline" className={`${BUTTON} h-[34px] gap-2 border-input px-3 text-sm`}><Download className="size-4 shrink-0" aria-hidden />Export report</Button>
        </DialogTrigger>
        <DialogContent className="max-h-[calc(100dvh-32px)] overflow-y-auto sm:max-w-[640px]">
          <DialogHeader>
            <DialogTitle>{pdf ? "Sign the HR Report" : "Export the HR Report"}</DialogTitle>
            <DialogDescription>{range.label}</DialogDescription>
          </DialogHeader>
          <fieldset className="flex flex-col gap-[6px]">
            <legend className="mb-[6px] text-[13px] font-medium text-[#18181b]">Format</legend>
            {FORMATS.map(({ value, label, hint }) => (
              <label key={value} className="flex cursor-pointer items-start gap-[10px] text-sm text-[#18181b]">
                <input type="radio" name="hr-report-format" checked={format === value} onChange={() => { setFormat(value); setError(undefined); }} className="mt-[3px] size-4 accent-[#5b2a86]" />
                <span>{label}<span className="block text-xs text-zinc-500">{hint}</span></span>
              </label>
            ))}
          </fieldset>
          {pdf && (
            <>
              <div className="max-h-[160px] overflow-y-auto border border-[#ebebeb] bg-[#fafafa] p-[12px]">
                <p className="mb-[4px] text-sm font-medium">Notes to the report</p>
                <ol className="list-decimal pl-[18px] text-[13px] text-[#52525b]">{notesFor(modules).map((note) => <li key={note}>{note}</li>)}</ol>
              </div>
              {saved === undefined ? <Skeleton className="h-[190px] w-full" /> : (
                <SignaturePad name={staffName} value={signature} onChange={sign} onUseSaved={useSaved} hasSaved={saved !== null} />
              )}
              {fresh && (
                <label className="flex items-center gap-[8px] text-sm"><input type="checkbox" checked={saveForNext} onChange={(e) => setSaveForNext(e.target.checked)} className="size-4 accent-[#5b2a86]" />Save this signature for next time</label>
              )}
              {saved && !fresh && signature === saved && (
                <button type="button" onClick={() => { void deleteSignature().then((r) => { if (r.error) setError(r.error); else { setSaved(null); setSignature(null); } }); }} className="self-start text-xs text-zinc-500 hover:underline">Delete my saved signature</button>
              )}
              <label className="flex items-start gap-[8px] text-[13px] text-[#52525b]"><input type="checkbox" checked={certified} disabled={!signature} onChange={(e) => setCertified(e.target.checked)} className="mt-[2px] size-4 accent-[#5b2a86]" />
                <span>By clicking Confirm &amp; print, you certify that you have reviewed and approved this report. {CERTIFICATION}</span></label>
            </>
          )}
          {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)} className="shadow-none">Cancel</Button>
            {pdf
              ? <Button type="button" disabled={busy || !ready} onClick={() => void exportPdf()} className="shadow-none">{busy ? "Preparing…" : "Confirm & print"}</Button>
              : <Button type="button" disabled={busy} onClick={() => void exportFile()} className="shadow-none">{busy ? "Exporting…" : "Export"}</Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {printing && typeof document !== "undefined" && createPortal(<HrReportSheet report={printing.report} signature={printing.signature} />, document.body)}
    </>
  );
}
