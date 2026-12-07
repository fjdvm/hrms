"use client";

import { FileSpreadsheet } from "lucide-react";
import { periodLabel } from "@/lib/attendance-format";
import type { Review } from "@/lib/attendance-import/service";

export const IMPORT_ACCEPT = ".xls,.xlsx,.csv";

const FACT = "flex gap-[8px]";
const FACT_LABEL = "w-[180px] shrink-0 text-[13px] text-[#71717a]";
const FACT_VALUE = "text-sm font-medium text-[#18181b]";

function size(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** Step 1: choose the scanner's file. Once it passed file-storage's check and was recognised, what was read from it is shown. */
export function ImportFileStep({ file, review, checking, onChoose }: { file?: File; review?: Review; checking: boolean; onChoose: (picked: File | undefined) => void }) {
  return (
    <>
      <label htmlFor="attendance-file" className="flex cursor-pointer flex-col items-center gap-[6px] rounded-lg border-[1.5px] border-dashed border-[#d4d4d8] bg-[#fafafa] px-[16px] py-[20px] focus-within:border-[#8b5cf6]">
        <FileSpreadsheet aria-hidden className="size-[20px] text-zinc-500" />
        <span className="max-w-full truncate text-sm font-medium text-[#18181b]">{file ? file.name : "Choose the scanner's report"}</span>
        <span className="text-xs text-[#71717a]">{file ? `${size(file.size)} · ${checking ? "checking it now" : "uploaded just now"} · ` : ".xls, .xlsx or .csv · "}<span className="font-medium text-[#5b2a86]">{file ? "Replace" : "Choose file"}</span></span>
        {review && !checking && <span className="rounded-full bg-[#dcfce7] px-[8px] py-[2px] text-xs font-medium text-[#166534]">Biometric scanner export detected</span>}
        <input id="attendance-file" type="file" accept={IMPORT_ACCEPT} disabled={checking} className="sr-only" onChange={(event) => { onChoose(event.target.files?.[0]); event.target.value = ""; }} />
      </label>
      {review && !checking && (
        <>
          <div className={FACT}><span className={FACT_LABEL}>Sheet read</span><span className={FACT_VALUE}>Attendance Logs</span></div>
          <div className={FACT}><span className={FACT_LABEL}>Period in the file</span><span className={FACT_VALUE}>{periodLabel(review.period.from, review.period.to, true)}</span></div>
          <div className={FACT}><span className={FACT_LABEL}>People in the file</span><span className={FACT_VALUE}>{review.people}</span></div>
        </>
      )}
      <p className="rounded-lg bg-[#f7f5fa] p-[12px] text-[13px] text-[#5a5368]">
        Accepted: .xls, .xlsx or .csv up to 25 MB. The file is checked for safety before it is read. Employees are matched by Biometric ID, never by the name in the file.
      </p>
    </>
  );
}
