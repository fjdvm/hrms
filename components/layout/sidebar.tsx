"use client";

import { tourGroupOf } from "@/lib/tour/groups";
import React from "react";
import { useMounted } from "@/hooks/use-mounted";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import { activeHref, sidebarFor } from "./sidebar-nav";
import { usePermittedPages } from "./staff-context";
import { SidebarProfileFooter } from "./sidebar-profile-footer";
import { SidebarNavSkeleton } from "./sidebar-nav-skeleton";
import { SidebarEnterpriseHeader } from "./sidebar-enterprise-header";

/** A white pill with dark purple text marks the page you are on (owner's design, 2026-12-12). */
const ACTIVE_PILL =
  "h-auto w-full flex items-center gap-3 px-3 py-[10px] rounded-xl text-[15px] font-medium text-sidebar-foreground transition-colors data-[active=true]:bg-white data-[active=true]:font-semibold data-[active=true]:text-[#2a0f3f] data-[active=true]:shadow-sm data-[active=true]:hover:bg-white data-[active=true]:hover:text-[#2a0f3f]";

export function Sidebar() {
  const pathname = usePathname();
  const { open, openMobile, setOpenMobile, toggleSidebar, isMobile } =
    useSidebar();
  const mounted = useMounted();
  const permittedPages = usePermittedPages();
  const sections = sidebarFor(permittedPages);
  const active = activeHref(pathname, sections);

  const isOpen = isMobile ? openMobile : open;

  const handleNavClick = () => {
    if (isMobile) {
      setOpenMobile(false);
    }
  };

  if (mounted && !isOpen) {
    return null;
  }

  return (
    <>
      {isMobile && (
        <div
          onClick={toggleSidebar}
          className="fixed inset-0 bg-background/80 backdrop-blur-sm z-[55] animate-in fade-in duration-200 motion-reduce:animate-none motion-reduce:transition-none"
        />
      )}
      <aside data-tour="sidebar" className="fixed left-0 top-0 h-full w-(--sidebar-width) flex flex-col sidebar-purple z-[60] transition-all duration-300 shadow-xl md:shadow-none animate-in slide-in-from-left duration-300 motion-reduce:animate-none motion-reduce:transition-none">
        <SidebarEnterpriseHeader isMobile={isMobile} />

        <SidebarContent className="px-3 py-4 overflow-y-auto">
          <SidebarGroup className="p-0">
            <SidebarGroupContent>
              {!mounted ? (
                <SidebarNavSkeleton rows={1} />
              ) : (
                sections.map((section, i) => (
                  <div key={section.label ?? i} className={i > 0 ? "mt-3" : undefined}>
                    {section.label && (
                      <SidebarGroupLabel className="h-auto px-2.5 pb-1.5 pt-3 text-[13px] font-medium text-[#cdb8e6]/80">
                        {section.label}
                      </SidebarGroupLabel>
                    )}
                    <SidebarMenu className="gap-0.5">
                      {section.items.map((item) => {
                        const ItemIcon = item.icon;
                        const { href } = item;
                        const isActive = href === active;

                        return (
                          <SidebarMenuItem key={item.name} data-tour={tourGroupOf(item.module)}>
                            <SidebarMenuButton
                              asChild
                              isActive={isActive}
                              className={ACTIVE_PILL}
                            >
                              <Link href={href} onClick={handleNavClick}>
                                <ItemIcon className="size-[18px] shrink-0" />
                                <span>{item.name}</span>
                              </Link>
                            </SidebarMenuButton>
                          </SidebarMenuItem>
                        );
                      })}
                    </SidebarMenu>
                  </div>
                ))
              )}
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>

        <SidebarFooter className="p-3">
          <SidebarProfileFooter />
        </SidebarFooter>

        <SidebarRail />
      </aside>
    </>
  );
}
