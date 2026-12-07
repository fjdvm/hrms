"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { SEARCH_FORM, SEARCH_ICON, SEARCH_INPUT } from "@/components/hiring/parts";
import { onboardingHref, type OnboardingTab } from "@/lib/onboarding-view";

const DEBOUNCE_MS = 300;

/** Search lives in the URL beside the tab; typing waits for a pause. The timer only delays a navigation. */
export function OnboardingSearch({ tab, search, position }: { tab: OnboardingTab; search: string; position?: string }) {
  const router = useRouter();
  const [value, setValue] = useState(search);
  const applied = useRef(search);

  useEffect(() => {
    const next = value.trim();
    if (next === applied.current) return;
    const timer = setTimeout(() => {
      applied.current = next;
      router.replace(onboardingHref({ tab, search: next, position }), { scroll: false });
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [value, tab, position, router]);

  return (
    <form role="search" className={SEARCH_FORM} onSubmit={(event) => event.preventDefault()}>
      <Search className={SEARCH_ICON} />
      <Input name="q" aria-label="Search new hires" placeholder="Search new hires" maxLength={100}
        value={value} onChange={(event) => setValue(event.target.value)} className={SEARCH_INPUT} />
    </form>
  );
}
