import type { ReactNode } from "react";
import { detailWidgetRowClass } from "@/components/dashboard/detail-widget-card";
import type { DashboardLayout, DetailWidget, KeySummaryCard } from "@/lib/dashboard";

/** Literal classes so Tailwind sees them: every card shares one row from `xl`. */
const CARD_COLUMNS: Record<number, string> = { 1: "", 2: "xl:grid-cols-2", 3: "xl:grid-cols-3", 4: "xl:grid-cols-4", 5: "xl:grid-cols-5" };

/**
 * Draws a `DashboardLayout`. The page and its loading skeleton both use it, with different `card` and
 * `widget` renderers, so the skeleton cannot drift from the real layout.
 */
export function DashboardGrid({
  layout,
  card,
  widget,
}: {
  layout: DashboardLayout;
  card: (card: KeySummaryCard) => ReactNode;
  widget: (widget: DetailWidget) => ReactNode;
}) {
  const { cards, rows } = layout;

  return (
    <>
      {cards.length > 0 && (
        <div className={`grid gap-md ${cards.length > 1 ? "sm:grid-cols-2" : ""} ${CARD_COLUMNS[cards.length] ?? "xl:grid-cols-5"}`}>{cards.map(card)}</div>
      )}
      {rows.map((row) => {
        // Hiring pipeline takes two thirds beside Needs attention.
        const pipeline = row[0].id === "hiring-pipeline" && row.length > 1;
        return (
          <div key={row[0].id} className={pipeline ? "grid gap-md xl:grid-cols-3" : detailWidgetRowClass(row.length)}>
            {row.map((w) => (
              <div key={w.id} className={pipeline && w.id === "hiring-pipeline" ? "xl:col-span-2" : undefined}>
                {widget(w)}
              </div>
            ))}
          </div>
        );
      })}
    </>
  );
}
