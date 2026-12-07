"use client";

import { createContext, useContext, useEffect } from "react";
import { useSidebar } from "@/components/ui/sidebar";

/** What the tour needs of the sidebar: whether it is a drawer, whether the drawer is open, and a way to open and close it. */
export type SidebarControl = { isMobile: boolean; openMobile: boolean; setOpenMobile: (open: boolean) => void };

/** A tiny store, so the tour (outside the sidebar's provider) can read and drive the drawer without a React state update inside an effect. */
export function createSidebarStore() {
  let value: SidebarControl | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next: SidebarControl) {
      if (value && value.isMobile === next.isMobile && value.openMobile === next.openMobile && value.setOpenMobile === next.setOpenMobile) return;
      value = next;
      listeners.forEach((listener) => listener());
    },
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
}
export type SidebarStore = ReturnType<typeof createSidebarStore>;

/** Without a provider (an account the Portal did not mark eligible) there is no store and the bridge below does nothing. */
export const SidebarStoreContext = createContext<SidebarStore | null>(null);
export const useSidebarStore = () => useContext(SidebarStoreContext);

/** Rendered inside the sidebar's provider: hands the tour the drawer's state and setter. Renders nothing. */
export function TourSidebarBridge() {
  const store = useSidebarStore();
  const { isMobile, openMobile, setOpenMobile } = useSidebar();
  useEffect(() => { store?.set({ isMobile, openMobile, setOpenMobile }); });
  return null;
}
