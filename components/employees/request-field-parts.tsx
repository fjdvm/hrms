/** Small pieces of the Account request form, shared by the single dialog and the bulk dialog. */
export const LABEL = "text-[13px] font-medium text-zinc-800";
export const FIELD = "h-auto rounded-lg border-[#e4e4e7] px-[12px] py-[9px] text-sm shadow-none";

export function Required() { return <span className="text-[#dc2626]">*</span>; }
export function Problem({ id, text }: { id: string; text?: string }) {
  return text ? <p id={id} role="alert" className="text-xs text-destructive">{text}</p> : null;
}
