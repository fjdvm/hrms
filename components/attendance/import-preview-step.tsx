"use client";

import { REJECTION_LABELS, coverageNote } from "@/lib/attendance-import/review-labels";
import type { Review } from "@/lib/attendance-import/service";

function Count({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-[2px] rounded-lg border border-[#e4e4e7] bg-white px-[12px] py-[10px]">
      <span className="text-xs text-[#71717a]">{label}</span>
      <span className="text-xl font-semibold text-[#18181b]">{value}</span>
    </div>
  );
}

/** Step 4: what would be saved, what would be left out and why, and what stays open. Nothing is saved until HR imports. */
export function ImportPreviewStep({ review }: { review: Review }) {
  const note = coverageNote(review.coverage);
  return (
    <>
      <div className="flex gap-[10px]">
        <Count label="People" value={review.people} />
        <Count label="Usable rows" value={review.usable} />
        <Count label="Rejected" value={review.rejected} />
        <Count label="Replace existing" value={review.replaces} />
      </div>
      {review.rejected > 0 && (
        <div className="flex flex-col gap-[6px]">
          <span className="text-[13px] font-medium text-[#18181b]">Rejected rows ({review.rejected})</span>
          {review.rejectedReasons.map((item) => <p key={item.reason} className="text-sm text-[#18181b]">{item.count} · {REJECTION_LABELS[item.reason]}</p>)}
        </div>
      )}
      {review.openDays > 0 && (
        <div className="flex flex-col gap-[6px]">
          <span className="text-[13px] font-medium text-[#18181b]">Open after import</span>
          <p className="text-sm text-[#18181b]">{review.openDays} {review.openDays === 1 ? "day" : "days"} with a time-in and no time-out. HR resolves {review.openDays === 1 ? "it" : "them"} in Performance.</p>
        </div>
      )}
      {note && <p className="rounded-lg bg-[#fef9e7] p-[12px] text-[13px] text-[#78350f]">{note}</p>}
    </>
  );
}
