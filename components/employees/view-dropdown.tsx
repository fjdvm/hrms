import { Check, ChevronDown } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export type ViewOption<T> = { value: T; label: string; count?: number };

/** The toolbar's "Label: value ⌄" dropdown, shared by the Status, Branch and Sort choices on Employee pages. */
export function ViewDropdown<T>({ label, ariaLabel, value, options, onChoose, align = "start" }: {
  label: string; ariaLabel: string; value: T; options: ViewOption<T>[]; onChoose: (value: T) => void; align?: "start" | "end";
}) {
  const current = options.find((option) => option.value === value);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={ariaLabel} className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-[9px] text-sm data-[state=open]:border-[#8b5cf6]">
        <span className="text-zinc-500">{label}:</span>
        <span className="max-w-[10rem] truncate font-medium text-zinc-900">{current?.label}</span>
        <ChevronDown className="size-4 shrink-0 text-zinc-500" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align={align} className="w-[220px] gap-[2px] rounded-[10px] border-[#e4e4e7] p-[6px]">
        {options.map((option) => {
          const chosen = option.value === value;
          return (
            <DropdownMenuItem key={option.label} onSelect={() => onChoose(option.value)} aria-current={chosen ? "true" : undefined}
              className={cn("gap-[10px] rounded-[6px] px-[10px] py-[9px] text-sm", chosen && "bg-[#f4f4f5] font-medium")}>
              <span className="truncate">{option.label}</span>
              {option.count !== undefined && <span className="text-xs text-zinc-500">{option.count}</span>}
              <Check className={chosen ? "ml-auto size-4 text-primary" : "ml-auto size-4 opacity-0"} />
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
