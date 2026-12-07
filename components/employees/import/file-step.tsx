"use client";

import { FileSpreadsheet } from "lucide-react";
import type { Preview } from "@/lib/employee-import/service";
import { NOTE } from "./parts";

export const IMPORT_ACCEPT = ".xls,.xlsx,.csv";
const FACT = "flex gap-[8px]";
const FACT_LABEL = "w-[180px] shrink-0 text-[13px] text-[#71717a]";
const FACT_VALUE = "text-sm font-medium text-[#18181b]";

function size(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** Step 1: choose the file. Once it passed file-storage's check and matched the template, what was read from it is shown. */
export function ImportFileStep({ file, preview, columnsMatched, checking, onChoose }: {
  file?: File; preview?: Preview; columnsMatched?: number; checking: boolean; onChoose: (picked: File | undefined) => void;
}) {
  return (
    <>
      <label htmlFor="employee-import-file" className="flex cursor-pointer flex-col items-center gap-[6px] border-[1.5px] border-dashed border-[#d4d4d8] bg-[#fafafa] px-[16px] py-[20px] focus-within:border-[#8b5cf6]">
        <FileSpreadsheet aria-hidden className="size-[20px] text-zinc-500" />
        <span className="max-w-full truncate text-sm font-medium text-[#18181b]">{file ? file.name : "Choose the employees file"}</span>
        <span className="text-xs text-[#71717a]">{file ? `${size(file.size)} · ${checking ? "checking it now" : "uploaded just now"} · ` : ".xls, .xlsx or .csv · "}<span className="font-medium text-[#5b2a86]">{file ? "Replace" : "Choose file"}</span></span>
        {preview && !checking && <span className="rounded-full bg-[#dcfce7] px-[8px] py-[2px] text-xs font-medium text-[#166534]">Employee template detected</span>}
        <input id="employee-import-file" type="file" accept={IMPORT_ACCEPT} disabled={checking} className="sr-only" onChange={(event) => { onChoose(event.target.files?.[0]); event.target.value = ""; }} />
      </label>
      {preview && !checking && (
        <>
          <div className={FACT}><span className={FACT_LABEL}>Rows in the file</span><span className={FACT_VALUE}>{preview.rowsInFile}</span></div>
          {columnsMatched !== undefined && <div className={FACT}><span className={FACT_LABEL}>Columns matched</span><span className={FACT_VALUE}>{columnsMatched} of 13</span></div>}
        </>
      )}
      <p className={NOTE}>
        Accepted: .xls, .xlsx or .csv up to 25 MB. The file is checked for safety before it is read. People are created as existing staff with no Portal account. Government numbers, bank details, addresses and emergency contacts are not imported.
      </p>
    </>
  );
}
