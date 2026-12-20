import { Label } from "@/components/ui/label";

/** The card and field wrappers the Job Posting form is built from, shared with its own sections. */
export const controlClass =
  "h-auto rounded-lg border-[#e4e4e7] bg-white px-[12px] py-[10px] text-sm text-[#18181b] shadow-none placeholder:text-[#a1a1aa] focus-visible:border-[#8b5cf6] aria-[invalid=true]:border-destructive";

export function Field({
  name,
  label,
  error,
  required,
  children,
}: {
  name: string;
  label: string;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-[6px]">
      <Label htmlFor={name} className="gap-[3px] text-[13px] font-medium text-[#27272a]">
        {label}
        {required && <span className="text-[#dc2626]"> *</span>}
      </Label>
      {children}
      {error && (
        <p id={`${name}-error`} className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export function Section({
  title,
  description,
  action,
  className,
  children,
}: {
  title: string;
  /** Extra classes on the card, e.g. `flex-1` to fill its column. */
  className?: string;
  description?: string;
  /** A control in the card header, beside the title. */
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className={`flex flex-col gap-[14px] rounded-xl border bg-card px-[20px] py-[18px] ${className ?? ""}`}>
      <div className="flex items-start justify-between gap-sm">
        <div className="flex flex-col gap-[2px]">
          <h2 className="text-[15px] font-semibold text-[#18181b]">{title}</h2>
          {description && <p className="text-xs text-[#71717a]">{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
