"use client";

import React from "react";
import { ChevronsUpDown, Check, X } from "lucide-react";
import {
  SidebarHeader,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { BrandLockup } from "@/components/brand/brand-lockup";
import { type SystemChild } from "./sidebar-nav";
import { leaveForSystem } from "@/lib/loading-bar/store";
import { useVisibleSystems } from "./use-visible-systems";

export function SidebarEnterpriseHeader({ isMobile }: { isMobile: boolean }) {
  const visibleSystems = useVisibleSystems();
  return (
    <SidebarHeader className="h-24 justify-center py-0 pl-3.5 pr-2.5 border-b border-sidebar-border">
      <div className="flex items-center justify-between gap-2">
        <div className="flex-1 min-w-0">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <div className="flex items-center p-1 rounded-xl hover:bg-sidebar-accent cursor-pointer transition-colors group gap-[11px]">
                <h1 className="sr-only">Bren Raphael&apos;s HRMS</h1>
                <BrandLockup system="HRMS" tone="Dark" short className="min-w-0 flex-1" />
                <ChevronsUpDown className="w-4 h-4 text-[#cdb8e6] shrink-0 group-hover:text-white transition-colors" />
              </div>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              className="sidebar-purple w-80 border border-white/20 z-[99999] p-3 space-y-1 shadow-2xl rounded-2xl"
              align="start"
              side="bottom"
              sideOffset={6}
            >
              <DropdownMenuLabel className="text-[13px] font-semibold text-[#cdb8e6] px-2 pt-1 pb-2">
                Select enterprise module
              </DropdownMenuLabel>
              {visibleSystems.map((sys: SystemChild) => {
                const SysIcon = sys.icon;
                return (
                  <DropdownMenuItem
                    key={sys.fullName}
                    onClick={() => {
                      if (sys.url) leaveForSystem(sys.url);
                    }}
                    className={`cursor-pointer flex items-center justify-between p-2.5 rounded-xl transition-all gap-3 ${
                      sys.active
                        ? "bg-white text-[#2a0f3f] shadow-sm focus:bg-white focus:text-[#2a0f3f]"
                        : "text-white focus:bg-white/10 focus:text-white"
                    }`}
                  >
                    <div className="flex items-center gap-3 overflow-hidden min-w-0 flex-1">
                      <div
                        className={`size-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                          sys.active ? "bg-[#5b2a86] text-white" : "bg-white/10 text-white"
                        }`}
                      >
                        <SysIcon className="size-[18px] shrink-0 text-current" />
                      </div>
                      <div className="flex flex-col min-w-0 overflow-hidden flex-1 justify-center gap-0.5">
                        <span
                          className={"font-semibold text-[13px] whitespace-normal break-words leading-snug"}
                        >
                          {sys.fullName}
                        </span>
                        <span className={`text-xs whitespace-normal break-words leading-tight ${sys.active ? "text-[#6b5a7d]" : "text-[#cdb8e6]"}`}>
                          {sys.desc}
                        </span>
                      </div>
                    </div>
                    {sys.active && (
                      <div className="size-6 rounded-full bg-[#5b2a86] text-white flex items-center justify-center shrink-0 ml-2">
                        <Check className="w-3 h-3 stroke-[3]" />
                      </div>
                    )}
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        {isMobile && (
          <SidebarTrigger
            className="text-[#cdb8e6] hover:text-white h-8 w-8 rounded-lg shrink-0 cursor-pointer"
            title="Close Sidebar"
          >
            <X className="w-5 h-5" />
          </SidebarTrigger>
        )}
      </div>
    </SidebarHeader>
  );
}
