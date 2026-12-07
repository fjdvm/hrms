import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { initialsOf } from "@/lib/hiring-mock";

export function Initials({ name }: { name: string }) {
  return (
    <span className="flex size-[30px] shrink-0 items-center justify-center rounded-full bg-accent text-[11px] font-semibold text-primary">
      {initialsOf(name)}
    </span>
  );
}

export function PersonCell({
  name,
  subtitle,
  href,
  badge,
}: {
  name: string;
  subtitle: string;
  href?: string;
  /** Shown beside the name, for example the previous employee badge. */
  badge?: React.ReactNode;
}) {
  const label = href ? (
    <Link href={href} className="font-medium text-primary after:absolute after:inset-0 hover:underline">
      {name}
    </Link>
  ) : (
    <span className="font-medium text-primary">{name}</span>
  );
  return (
    <div className="flex min-w-0 items-center gap-[10px]">
      <Initials name={name} />
      <div className="flex min-w-0 flex-col gap-[2px] text-left">
        <span className="flex min-w-0 items-center gap-[8px] text-sm leading-[normal]"><span className="truncate" title={name}>{label}</span>{badge}</span>
        <span className="truncate text-xs leading-[normal] text-muted-foreground" title={subtitle}>{subtitle}</span>
      </div>
    </div>
  );
}

export function InfoNote({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-lg bg-muted px-[12px] py-[10px] text-xs text-muted-foreground">
      {children}
    </p>
  );
}

export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="flex items-center gap-xs self-start text-[13px] font-medium text-zinc-500 hover:text-foreground"
    >
      <ChevronLeft className="size-4" />
      {children}
    </Link>
  );
}

export const HEAD = "h-auto px-0 py-3 pr-3 text-xs font-medium text-muted-foreground last:pr-0";
export const CELL = "px-0 py-3.5 pr-3 text-sm text-foreground last:pr-0";
/** A filter control (search box, dropdown trigger) in a StatusTabs filter row: the Portal field. */
export const FILTER_FIELD =
  "flex h-auto items-center gap-2 rounded-lg border border-input bg-card px-3 py-[9px] text-sm leading-[normal] shadow-none";
/** A search box in a filter row: the form wraps a leading Search icon and an Input styled as a Portal field. */
export const SEARCH_FORM = "relative w-full sm:w-[280px]";
export const SEARCH_ICON = "pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground";
export const SEARCH_INPUT =
  "h-auto rounded-lg border-input bg-card py-[9px] pl-9 text-sm leading-[normal] shadow-none placeholder:text-muted-foreground/70 focus-visible:ring-2 focus-visible:ring-ring";
/** The bordered white panel a list table sits in. */
export const TABLE_PANEL = "flex flex-col overflow-x-auto rounded-xl border border-border bg-card px-5 py-1";

export function PageHeader({
  title,
  subtitle,
  badge,
  stacked,
  children,
}: {
  title: string;
  subtitle: string;
  badge?: React.ReactNode;
  /** Below `sm` the title and subtitle take the whole row and the buttons wrap under them. */
  stacked?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-sm">
      <div className={cn("flex min-w-0 flex-1 flex-col gap-xs", stacked && "max-sm:basis-full")}>
        <div className="flex items-center gap-[10px]">
          <h1 className="text-2xl font-semibold text-foreground">{title}</h1>
          {badge}
        </div>
        <p className="text-sm text-muted-foreground">{subtitle}</p>
      </div>
      {children}
    </div>
  );
}

export const PAGE = "flex flex-col gap-[20px] px-md py-[28px] sm:px-xl";

export function CardTitle({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className={cn("flex items-center gap-sm")}>
      <h2 className="flex-1 text-[15px] font-semibold text-zinc-900">{children}</h2>
      {aside}
    </div>
  );
}

/** The profile's two columns: the main cards, and a 380px column beside them on wide screens. */
export function ProfileColumns({ main, aside }: { main: React.ReactNode; aside: React.ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-[16px] lg:flex-row">
      <div className="flex w-full min-w-0 flex-1 flex-col gap-[16px]">{main}</div>
      <div className="flex w-full shrink-0 flex-col gap-[16px] lg:w-[380px]">{aside}</div>
    </div>
  );
}
