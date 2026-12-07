import type { ReactNode } from "react";

/** Square, per the square-containers rule: the shared Dialog rounds its corners, so the dialog overrides both sizes. */
export const DIALOG_CLASS = "max-h-[calc(100dvh-32px)] overflow-y-auto rounded-none sm:rounded-none sm:max-w-[620px]";
export const BUTTON = "h-auto rounded-lg px-[16px] py-[9px] font-medium shadow-none";
export const NOTE = "bg-[#f7f5fa] p-[12px] text-[13px] text-[#5a5368]";
export const WARNING = "bg-[#fef9e7] p-[12px] text-[13px] text-[#78350f]";

/** A number with its label, in a square tile. */
export function Count({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-[2px] border border-[#e4e4e7] bg-white px-[12px] py-[10px]">
      <span className="truncate text-xs text-[#71717a]">{label}</span>
      <span className="text-xl font-semibold text-[#18181b]">{value}</span>
    </div>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-[6px]">
      <span className="text-[13px] font-medium text-[#18181b]">{title}</span>
      {children}
    </div>
  );
}
