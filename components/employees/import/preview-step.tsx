"use client";

import type { Preview } from "@/lib/employee-import/service";
import { Count, NOTE, Section, WARNING } from "./parts";

/** The rejected rows grouped by reason, most common first: "2 · Already exists." */
export function groupReasons(rejections: Preview["rejections"]): { reason: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const { reasons } of rejections) for (const reason of reasons) counts.set(reason, (counts.get(reason) ?? 0) + 1);
  return [...counts].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason));
}

/** Step 3: what would be created and what would be left out and why. Nothing is created until HR confirms. */
export function ImportPreviewStep({ preview }: { preview: Preview }) {
  return (
    <>
      <div className="flex gap-[10px]">
        <Count label="Rows in the file" value={preview.rowsInFile} />
        <Count label="Ready to create" value={preview.ready} />
        <Count label="Rejected" value={preview.rejected} />
        <Count label="No Biometric ID" value={preview.withoutBiometricId} />
      </div>
      {preview.rejected > 0 && (
        <Section title={`Rejected rows (${preview.rejected})`}>
          {groupReasons(preview.rejections).map((item) => <p key={item.reason} className="text-sm text-[#18181b]">{item.count} · {item.reason}</p>)}
          {preview.more > 0 && <p className="text-xs text-[#71717a]">{preview.more} more rejected {preview.more === 1 ? "row is" : "rows are"} not listed here. Every rejected row is in the file you can download after creating.</p>}
        </Section>
      )}
      {preview.ready > 0 && (
        <Section title="After they are created">
          <p className="text-sm text-[#18181b]">{preview.ready} {preview.ready === 1 ? "Employee shows" : "Employees show"} “Account not set up” until HR links a Portal account.</p>
        </Section>
      )}
      {preview.ready === 0 && <p role="alert" className={WARNING}>No row can be created. Fix the rejected rows in the file and upload it again.</p>}
      <p className={preview.ready === 0 ? NOTE : WARNING}>
        New Employees start as Probationary or Regular from the status column. Government numbers, bank details, addresses and emergency contacts are not imported; HR adds them on each record.
      </p>
    </>
  );
}
