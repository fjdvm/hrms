import Link from "next/link";

import { cn } from "@/lib/utils";

export interface StatusTab<K extends string = string> {
  key: K;
  label: React.ReactNode;
  /** A number, or a skeleton while it loads. Left out, no pill shows. */
  count?: React.ReactNode;
  /** URL-driven tab: renders a Link with aria-current. */
  href?: string;
  /** Extra click handling for a link tab, such as an optimistic highlight. */
  onClick?: React.MouseEventHandler<HTMLAnchorElement>;
  icon?: React.ReactNode;
}

/** One underline tab; shared with Radix tab triggers that need the same look. */
export const TAB =
  "-mb-px flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 py-3 text-[13px] leading-[normal] outline-none focus-visible:ring-2 focus-visible:ring-ring";
export const TAB_ON = "border-primary font-semibold text-primary";
export const TAB_OFF = "border-transparent font-medium text-muted-foreground hover:text-foreground";

export function TabCount({ value, active }: { value: React.ReactNode; active: boolean }) {
  return (
    <span
      className={cn(
        "rounded-full px-1.5 text-[11px] font-semibold",
        active ? "bg-primary text-primary-foreground" : "bg-accent text-muted-foreground",
      )}
    >
      {value}
    </span>
  );
}

/**
 * The one tab strip for every page (the Portal User management look): underline tabs in a white card, with an
 * optional filter row under a divider. Tabs with an `href` are links (URL state); without one they are buttons.
 */
export function StatusTabs<K extends string>({
  label,
  tabs,
  active,
  onSelect,
  children,
  plain = false,
  className,
}: {
  label: string;
  tabs: readonly StatusTab<K>[];
  active: K | undefined;
  onSelect?: (key: K) => void;
  children?: React.ReactNode;
  /** No card, just the tabs on an underline. */
  plain?: boolean;
  className?: string;
}) {
  const links = tabs.some((tab) => tab.href);
  const items = tabs.map((tab) => {
    const on = tab.key === active;
    const body = (
      <>
        {tab.icon}
        {tab.label}
        {tab.count !== undefined && <>{" "}<TabCount active={on} value={tab.count} /></>}
      </>
    );

    return tab.href ? (
      <Link
        aria-current={on ? "page" : undefined}
        className={cn(TAB, on ? TAB_ON : TAB_OFF)}
        href={tab.href}
        key={tab.key}
        onClick={tab.onClick}
      >
        {body}
      </Link>
    ) : (
      <button
        aria-selected={on}
        className={cn(TAB, on ? TAB_ON : TAB_OFF)}
        key={tab.key}
        onClick={() => onSelect?.(tab.key)}
        role="tab"
        type="button"
      >
        {body}
      </button>
    );
  });

  const strip = cn(
    "flex gap-5 overflow-x-auto",
    plain ? "border-b border-border" : "px-4",
    !plain && children && "border-b border-border",
  );

  return (
    <div className={cn("shrink-0", !plain && "rounded-xl border border-border bg-card", className)}>
      {links ? (
        <nav aria-label={label} className={strip}>
          {items}
        </nav>
      ) : (
        <div aria-label={label} className={strip} role="tablist">
          {items}
        </div>
      )}
      {children && <div className={plain ? "py-3" : "px-4 py-3"}>{children}</div>}
    </div>
  );
}
