import { PageHeader } from "@/components/hiring/parts";

export const PERFORMANCE_TITLE = "Performance";
export const PERFORMANCE_SUBTITLE = "Weighted scores per evaluation period";

/**
 * The Performance header, shared by the page and its loading page so both have the same shape. The title and subtitle come first. The buttons follow in
 * one wrapping row: below `sm` the period picker takes the whole row (it is `max-sm:w-full`) and the other buttons wrap under it, as in the mobile frames;
 * from `sm` up they sit beside the title, unchanged.
 */
export function PerformanceHeader({ children }: { children: React.ReactNode }) {
  return (
    <PageHeader title={PERFORMANCE_TITLE} subtitle={PERFORMANCE_SUBTITLE} stacked>
      <div className="flex flex-wrap items-center gap-sm max-sm:w-full">{children}</div>
    </PageHeader>
  );
}
