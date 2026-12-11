"use client";

import { useState } from "react";
import { EllipsisVertical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useRowOpener } from "@/components/employees/onboarding-clickable-row";

/**
 * An Actions modal with an Onboarding row's buttons stacked full width. Inside a clickable row, clicking the row opens
 * it; elsewhere a ⋮ button does. Each action still opens its own dialog or panel, on top of this one.
 */
export function OnboardingRowActions({ name, employeeNumber, accountState, children }: {
  name: string; employeeNumber: string; accountState: string; children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const fromRow = useRowOpener(() => setOpen(true)); // inside a clickable row, the row opens the modal and there is no ⋮ button
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {!fromRow && <DialogTrigger asChild>
        <Button type="button" variant="ghost" size="icon" aria-label={`Actions for ${name}`}
          className="size-[32px] rounded-lg text-zinc-500 hover:bg-[#f5f2f9] hover:text-[#5b2a86] data-[state=open]:bg-[#f5f2f9] data-[state=open]:text-[#5b2a86]">
          <EllipsisVertical className="size-[18px]" aria-hidden />
        </Button>
      </DialogTrigger>}
      <DialogContent showClose={false} overlayClassName="bg-[rgba(18,13,26,0.45)]"
        className="w-[calc(100vw-32px)] max-w-[380px] gap-0 rounded-2xl border-0 p-0 shadow-[0_20px_24px_rgba(0,0,0,0.2)] sm:max-w-[380px] sm:rounded-2xl sm:p-0 md:max-w-[380px] lg:max-w-[380px]">
        <div className="flex flex-col gap-[3px] border-b border-[#ebebeb] px-[24px] pb-[16px] pt-[20px]">
          <DialogTitle className="text-[17px] font-semibold leading-[normal] tracking-normal text-foreground">Actions</DialogTitle>
          <DialogDescription className="text-[13px] leading-[normal] text-zinc-500">{name} · {employeeNumber} · {accountState}</DialogDescription>
        </div>
        <div className="flex flex-col gap-[8px] px-[24px] py-[18px] [&>button]:h-auto [&>button]:w-full [&>button]:justify-center [&>button]:py-[9px] [&>button]:text-sm">
          {children}
        </div>
        <div className="flex justify-end border-t border-[#ebebeb] px-[24px] py-[14px]">
          <DialogClose asChild>
            <Button type="button" variant="ghost" className="h-auto px-[12px] py-[6px] text-zinc-500 shadow-none">Close</Button>
          </DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  );
}
