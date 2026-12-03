"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { SEARCH_FORM, SEARCH_ICON, SEARCH_INPUT } from "@/components/hiring/parts";
import { applicantsHref } from "@/lib/application-view";
import type { ApplicationTab } from "@/lib/applications";

const DEBOUNCE_MS = 300;

/** Search lives in the URL beside the Stage tab; typing waits for a pause, keeps the tab, Job and returns to page 1. */
export function ApplicantSearch({ stage, search, job }: { stage: ApplicationTab; search: string; job?: string }) {
  const router = useRouter();
  const [value, setValue] = useState(search);
  const applied = useRef(search);

  useEffect(() => {
    const next = value.trim();
    if (next === applied.current) return;
    const timer = setTimeout(() => {
      applied.current = next;
      router.replace(applicantsHref({ stage, search: next, job }), { scroll: false });
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [value, stage, job, router]);

  return (
    <form role="search" className={SEARCH_FORM} onSubmit={(event) => event.preventDefault()}>
      <Search className={SEARCH_ICON} />
      <Input
        name="q"
        aria-label="Search applicants by name or email"
        placeholder="Search name or email"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        className={SEARCH_INPUT}
      />
    </form>
  );
}
