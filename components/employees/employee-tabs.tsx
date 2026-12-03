"use client";

import { useState, type ReactNode } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TAB, TAB_OFF, TabCount } from "@/components/ui/status-tabs";
import { cn } from "@/lib/utils";

const TRIGGER = cn(TAB, TAB_OFF, "rounded-none bg-transparent px-0 shadow-none ring-offset-0 data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:font-semibold data-[state=active]:text-primary data-[state=active]:shadow-none");

/** The data is already on the page, so switching tabs never refetches. */
export function EmployeeTabs({ documentCount, details, documents, history, activity, training }: {
  documentCount: number; details: ReactNode; documents: ReactNode; history: ReactNode; activity: ReactNode;
  /** The Training history, only for Staff who hold the Training Module. */
  training?: ReactNode;
}) {
  const [tab, setTab] = useState("details");
  return (
    <Tabs value={tab} onValueChange={setTab} className="flex flex-col gap-[20px]">
      {/* One row of underline tabs in a card; on a phone it scrolls sideways. */}
      <TabsList aria-label="Employee record" className="h-auto w-full flex-nowrap justify-start gap-5 overflow-x-auto rounded-xl border border-border bg-card p-0 px-4 text-muted-foreground [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <TabsTrigger value="details" className={TRIGGER}>Details</TabsTrigger>
        <TabsTrigger value="documents" className={TRIGGER}>Documents <TabCount value={documentCount} active={tab === "documents"} /></TabsTrigger>
        <TabsTrigger value="history" className={TRIGGER}>Employment history</TabsTrigger>
        <TabsTrigger value="activity" className={TRIGGER}>Activity</TabsTrigger>
        {training && <TabsTrigger value="training" className={TRIGGER}>Training history</TabsTrigger>}
      </TabsList>
      <TabsContent value="details" className="mt-0">{details}</TabsContent>
      <TabsContent value="documents" className="mt-0">{documents}</TabsContent>
      <TabsContent value="history" className="mt-0">{history}</TabsContent>
      <TabsContent value="activity" className="mt-0">{activity}</TabsContent>
      {training && <TabsContent value="training" className="mt-0">{training}</TabsContent>}
    </Tabs>
  );
}
