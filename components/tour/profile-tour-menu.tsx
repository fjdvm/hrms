"use client";

import { useRef } from "react";
import { Compass } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { replayLine } from "@/lib/tour/replay";
import { useTour } from "./tour-provider";

/**
 * Turns the profile card into a menu trigger with one item, Take the tour. Only used for a tour-eligible account; the card keeps its own markup
 * as `children`. Choosing the item starts the replay once the menu has closed, so focus goes to the tour's callout instead of back to the card.
 */
export function ProfileTourMenu({ children }: { children: React.ReactNode }) {
  const { stepCount, replay } = useTour();
  const starting = useRef(false);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <div role="button" tabIndex={0} aria-haspopup="menu" aria-label="Profile menu" className="cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#5b2a86] focus-visible:ring-offset-2">
          {children}
        </div>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side="top" align="start" sideOffset={8}
        onCloseAutoFocus={(event) => { if (!starting.current) return; starting.current = false; event.preventDefault(); replay(); }}
        className="w-(--radix-dropdown-menu-trigger-width) rounded-none border-[#e3e0e8] bg-white p-[6px] shadow-[0_8px_24px_rgba(26,13,51,0.18)] motion-reduce:animate-none motion-reduce:transition-none"
      >
        <DropdownMenuItem
          onSelect={() => { starting.current = true; }}
          className="flex cursor-pointer items-center gap-[10px] rounded-none px-[10px] py-[9px] focus:bg-[#f5f0fa] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#5b2a86]"
        >
          <Compass aria-hidden className="size-[18px] shrink-0 text-[#5b2a86]" />
          <span className="flex flex-col gap-px">
            <span className="text-[14px] font-medium leading-[normal] text-[#1c1a24]">Take the tour</span>
            <span className="text-[12px] leading-[normal] text-[#6b6675]">{replayLine(stepCount)}</span>
          </span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
