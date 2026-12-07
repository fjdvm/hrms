"use client";

import { useRouter } from "next/navigation";
import { Check, ChevronDown } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { FILTER_FIELD } from "@/components/hiring/parts";
import { onboardingHref, type OnboardingTab } from "@/lib/onboarding-view";

/** Position lives in the URL beside the tab and search; choosing one keeps both. */
export function OnboardingPositionFilter({ tab, search, position, positions }: { tab: OnboardingTab; search?: string; position?: string; positions: string[] }) {
  const router = useRouter();
  const choose = (next?: string) => router.push(onboardingHref({ tab, search, position: next }));
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className={cn(FILTER_FIELD, "w-full outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto sm:max-w-[320px] data-[state=open]:ring-2 data-[state=open]:ring-ring")}>
        <span className="text-muted-foreground">Position:</span>
        <span className="truncate font-medium">{position ?? "All positions"}</span>
        <ChevronDown className="ml-auto size-4 shrink-0 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-[min(320px,calc(100vw-2rem))] gap-[2px] border-[#e4e4e7] p-[6px] shadow-[0_1px_1.5px_rgba(0,0,0,0.06),0_8px_12px_rgba(0,0,0,0.1)]">
        <Item label="All positions" selected={position === undefined} onSelect={() => choose()} />
        {positions.map((name) => <Item key={name} label={name} selected={name === position} onSelect={() => choose(name)} />)}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Item({ label, selected, onSelect }: { label: string; selected: boolean; onSelect: () => void }) {
  return (
    <DropdownMenuItem onSelect={onSelect} aria-current={selected ? "true" : undefined} className={cn("gap-[10px] px-[10px] py-[9px] text-sm", selected && "bg-[#f4f4f5] font-medium")}>
      <span className="truncate">{label}</span>
      <Check className={selected ? "ml-auto size-4 text-primary" : "ml-auto size-4 opacity-0"} />
    </DropdownMenuItem>
  );
}
