import { Cake } from "lucide-react";
import type { BirthdayCheck } from "@/lib/previous-employee-birthday";

/** What the birthday comparison means for the possible previous employee flag. Information only; the dates are never shown and nothing is blocked. */
export function BirthdayCheckNote({ check }: { check: BirthdayCheck }) {
  const match = check === "match";
  return (
    <p role="status" className={`flex items-start gap-[8px] border px-[14px] py-[10px] text-[13px] ${match ? "border-amber-200 bg-amber-50 text-amber-900" : "border-[#ebebeb] bg-[#fafafa] text-zinc-600"}`}>
      <Cake aria-hidden className="mt-[2px] size-4 shrink-0" />
      {match
        ? "The birthday matches the former employee, which makes it more likely to be the same person."
        : "The birthday differs from the former employee's. This is for information only and does not stop the offer."}
    </p>
  );
}
