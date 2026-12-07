"use client";

import type { ImportResult } from "@/lib/employee-import/service";
import { Count, NOTE, Section } from "./parts";

/** Step 4: what was created and what is left to do. The rejected rows can be downloaded, fixed and uploaded again. */
export function ImportResultStep({ result }: { result: ImportResult }) {
  return (
    <>
      <div className="flex gap-[10px]">
        <Count label="Created" value={result.created} />
        <Count label="Rejected" value={result.rejected} />
        <Count label="Biometric IDs linked" value={result.created - result.withoutBiometricId} />
        <Count label="Account not set up" value={result.created} />
      </div>
      {result.rejected > 0 && (
        <Section title={`Rows to fix (${result.rejected})`}>
          <p className="text-sm text-[#18181b]">Download the rejected rows, fix them in the file and upload it again. People already created are skipped.</p>
        </Section>
      )}
      <Section title="Next steps">
        <p className="text-sm text-[#18181b]">Link or create each Portal account, then add government numbers, bank details and emergency contacts on the record.</p>
      </Section>
      <p role="status" className={NOTE}>Attendance imports now match these people by their Biometric ID.</p>
    </>
  );
}

/** Saves the rejected rows file (base64 .xlsx) through the browser. Nothing is kept by HRMS. */
export function downloadRejectedRows(base64: string): void {
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "employee-import-rejected-rows.xlsx";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
