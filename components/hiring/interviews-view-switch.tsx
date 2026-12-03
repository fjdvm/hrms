"use client";

import { Calendar, LayoutGrid } from "lucide-react";
import { StatusTabs } from "@/components/ui/status-tabs";
import type { InterviewsView } from "@/lib/calendar-view";
import { useOptimisticNav } from "@/hooks/use-optimistic-nav";

/** The By job | Calendar switch shared by both Interviews screens. */
export function InterviewsViewSwitch({ current }: { current: InterviewsView }) {
  const { shown, go } = useOptimisticNav(current);
  const tab = (key: InterviewsView, href: string, label: string, Icon: typeof Calendar) => ({
    key, href, label, onClick: go(key, href), icon: <Icon aria-hidden className="size-[14px]" />,
  });
  return (
    <StatusTabs
      label="Interviews view"
      active={shown}
      tabs={[tab("by-job", "/interviews", "By job", LayoutGrid), tab("calendar", "/interviews?view=calendar", "Calendar", Calendar)]}
    />
  );
}
