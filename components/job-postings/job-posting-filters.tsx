"use client";

import { useTrackedTransition } from "@/hooks/use-loading-bar";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useOptimistic, useState, type ReactNode } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { StatusTabs } from "@/components/ui/status-tabs";
import { SEARCH_FORM, SEARCH_ICON, SEARCH_INPUT, TABLE_PANEL } from "@/components/hiring/parts";
import { TableSkeleton } from "@/components/shared/table-skeleton";
import { STATUS_FILTERS } from "@/lib/job-posting-view";

/** Filter and search live in the URL, so the server renders exactly what the link says. */
export function JobPostingFilters({ counts, children }: { counts: Record<string, number>; children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTrackedTransition();
  const [optimisticParams, setOptimisticParams] = useOptimistic(params.toString());
  const status = new URLSearchParams(optimisticParams).get("status") ?? "";
  const [query, setQuery] = useState(params.get("q") ?? "");

  function update(next: { status?: string; q?: string }) {
    const search = new URLSearchParams(optimisticParams);
    for (const [key, value] of Object.entries(next)) {
      if (value) search.set(key, value);
      else search.delete(key);
    }
    const qs = search.toString();
    startTransition(() => {
      setOptimisticParams(qs);
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    });
  }

  return (
    <>
      <StatusTabs
        label="Filter by status"
        active={status}
        onSelect={(status) => update({ status })}
        tabs={STATUS_FILTERS.map((filter) => ({ key: filter.value, label: filter.label, count: counts[filter.value] ?? 0 }))}
      >
        <form
          className={SEARCH_FORM}
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            update({ q: query.trim() });
          }}
        >
          <Search className={SEARCH_ICON} />
          <Input
            name="q"
            aria-label="Search Job Postings by title"
            placeholder="Search by title…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className={SEARCH_INPUT}
          />
        </form>
      </StatusTabs>
      <div aria-busy={pending}>
        {pending ? <div className={TABLE_PANEL}><TableSkeleton columns={4} showToolbar={false} /></div> : children}
      </div>
    </>
  );
}
