"use client";

import React, { useState } from "react";
import { Loader2, LogOut } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { LOGOUT_PATH } from "@/lib/portal/config";
import { ProfileTourMenu } from "@/components/tour/profile-tour-menu";
import { useTour } from "@/components/tour/tour-provider";
import { useStaff } from "./staff-context";

export function SidebarProfileFooter() {
  const { name, username, email, role } = useStaff();
  const { eligible } = useTour();
  const [loggingOut, setLoggingOut] = useState(false);
  const initials = name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .substring(0, 2)
    .toUpperCase();

  // One compact card on the purple sidebar: who is signed in, and Log out beside them (owner's design, 2026-12-12).
  const card = (
    <div data-tour="profile" className="flex min-w-0 flex-1 items-center gap-3">
      <Avatar className="size-11 shrink-0">
        <AvatarFallback className="bg-[#cdb8e6] text-[#2a0f3f] text-sm font-semibold">
          {initials}
        </AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-semibold leading-tight text-white" title={email || undefined}>
          {name}
        </p>
        <p className="truncate text-xs leading-tight text-[#e5d8f3]">
          <span>{role}</span> · <span>{username}</span>
        </p>
      </div>
    </div>
  );

  return (
    <div className="flex w-full items-center gap-3 rounded-2xl bg-white/10 p-3">
      {eligible ? <ProfileTourMenu>{card}</ProfileTourMenu> : card}

      {/* Loading starts on submit: disabling the button in its onClick cancels the submission. */}
      <form id="logout-form" action={LOGOUT_PATH} method="post" onSubmit={() => setLoggingOut(true)} />
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Log out"
            title="Log out"
            className="size-10 shrink-0 rounded-xl border border-white/25 text-white hover:bg-white/10 hover:text-white"
          >
            <LogOut aria-hidden className="size-[18px]" />
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent
          onEscapeKeyDown={(event) => loggingOut && event.preventDefault()}
          className="w-[calc(100%-2rem)] max-w-[24rem] sm:max-w-[24rem] md:max-w-[24rem] lg:max-w-[24rem] gap-4 p-6 sm:p-6 rounded-xl"
        >
          <AlertDialogHeader className="gap-2 text-left">
            <AlertDialogTitle className="text-lg font-semibold">Log out?</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to log out of the Enterprise Suite?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-row justify-end gap-2 sm:space-x-0">
            <AlertDialogCancel disabled={loggingOut} className="mt-0 sm:mt-0">
              Cancel
            </AlertDialogCancel>
            {/* A plain button, not AlertDialogAction: that would close the dialog and hide the loading state. */}
            <Button
              type="submit"
              form="logout-form"
              disabled={loggingOut}
              className="bg-zinc-900 text-white hover:bg-zinc-800"
            >
              {loggingOut && <Loader2 aria-hidden className="size-4 animate-spin" />}
              {loggingOut ? "Logging out…" : "Log out"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
