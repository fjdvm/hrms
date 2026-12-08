"use client";

import type { ImportResult, Preview } from "@/lib/employee-import/service";
import type { Rejection } from "@/lib/employee-import/rules";
import { DownloadRejectedRows } from "./download-rejected-rows";

const TILE = "flex flex-1 flex-col gap-[2px] border border-[#e4e4e7] bg-white px-[12px] py-[10px]";
const HEADING = "text-[13px] font-medium text-[#18181b]";
const LINE = "text-sm text-[#18181b]";

function Tile({ label, value }: { label: string; value: number }) {
  return <div className={TILE}><span className="text-xs text-[#71717a]">{label}</span><span className="text-[20px] font-semibold text-[#18181b]">{value}</span></div>;
}

/** Each reason once, with how many rows it covers and which rows (row numbers only; nothing from the file is repeated). */
function groups(list: readonly Rejection[]) {
  const byReason = new Map<string, number[]>();
  for (const { line, reason } of list) byReason.set(reason, [...(byReason.get(reason) ?? []), line]);
  return [...byReason].sort((a, b) => b[1].length - a[1].length);
}
const rowsLabel = (lines: number[]) => `row${lines.length === 1 ? "" : "s"} ${lines.slice(0, 6).join(", ")}${lines.length > 6 ? ", …" : ""}`;

/** Step 2: the counts and every rejection reason, before anything is created. */
export function ImportEmployeesPreviewStep({ preview }: { preview: Preview }) {
  const shown = groups(preview.rejectedList);
  return (
    <>
      <div className="flex gap-[10px]">
        <Tile label="Rows in the file" value={preview.total} />
        <Tile label="Ready to create" value={preview.ready} />
        <Tile label="Rejected" value={preview.rejected} />
        <Tile label="No Biometric ID" value={preview.withoutBiometricId} />
      </div>
      {preview.rejected > 0 && (
        <div className="flex flex-col gap-[6px]">
          <p className={HEADING}>Rejected rows ({preview.rejected})</p>
          {shown.map(([reason, lines]) => <p key={reason} className={LINE}>{lines.length} · {reason} <span className="text-xs text-[#71717a]">({rowsLabel(lines)})</span></p>)}
          {preview.rejected > preview.rejectedList.length && <p className="text-xs text-[#71717a]">And {preview.rejected - preview.rejectedList.length} more with the same kinds of problems.</p>}
          <div className="flex items-center gap-[8px]"><DownloadRejectedRows rows={preview.rejectedRows} /></div>
        </div>
      )}
      <div className="flex flex-col gap-[6px]">
        <p className={HEADING}>After they are created</p>
        <p className={LINE}>{preview.ready} {preview.ready === 1 ? "Employee shows" : "Employees show"} “Account not set up” until HR links a Portal account.</p>
      </div>
      <p className="bg-[#fef9e7] p-[12px] text-[13px] text-[#78350f]">
        New Employees start as Probationary or Regular from the status column. Government numbers, bank details, addresses and emergency contacts are not imported; HR adds them on each record.
      </p>
    </>
  );
}

/** Step 3: what was created. */
export function ImportEmployeesResultStep({ result }: { result: ImportResult }) {
  return (
    <>
      <div className="flex gap-[10px]" role="status">
        <Tile label="Created" value={result.created} />
        <Tile label="Rejected" value={result.rejected} />
        <Tile label="Biometric IDs linked" value={Math.max(0, result.created - result.withoutBiometricId)} />
        <Tile label="Account not set up" value={result.created} />
      </div>
      {result.rejected > 0 && (
        <div className="flex flex-col gap-[6px]">
          <p className={HEADING}>Rows to fix ({result.rejected})</p>
          <p className={LINE}>Download the rejected rows, fix them in the file and upload it again. People already created are skipped.</p>
        </div>
      )}
      <div className="flex flex-col gap-[6px]">
        <p className={HEADING}>Next steps</p>
        <p className={LINE}>Link or create each Portal account, then add government numbers, bank details and emergency contacts on the record.</p>
      </div>
      <p className="bg-[#f7f5fa] p-[12px] text-[13px] text-[#5a5368]">Attendance imports now match these people by their Biometric ID.</p>
    </>
  );
}
