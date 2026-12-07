"use client";

import { createContext, useContext, useMemo, useState } from "react";
import { stepsForReplay } from "@/lib/tour/select";
import { createSidebarStore, SidebarStoreContext } from "./sidebar-control";
import { Tour } from "./tour";

type TourControl = { eligible: boolean; stepCount: number; replay: () => void };

/** Without a provider (an account the Portal did not mark eligible) there is no tour: no menu, no steps, nothing to start. */
const NONE: TourControl = { eligible: false, stepCount: 0, replay: () => {} };
const TourContext = createContext<TourControl>(NONE);
export const useTour = () => useContext(TourContext);

/**
 * Lets the profile card replay the tour. Only mounted for a tour-eligible account. A replay shows the full tour for the Modules held now,
 * even after it was finished or skipped, and records the current version again when it ends.
 */
export function TourProvider({ permittedPages, children }: { permittedPages: string[]; children: React.ReactNode }) {
  const [run, setRun] = useState(0);
  const [sidebarStore] = useState(createSidebarStore);
  const steps = useMemo(() => stepsForReplay(permittedPages), [permittedPages]);
  const control = useMemo<TourControl>(() => ({ eligible: true, stepCount: steps.length, replay: () => setRun((n) => n + 1) }), [steps.length]);
  return (
    <TourContext.Provider value={control}>
      <SidebarStoreContext.Provider value={sidebarStore}>
        {children}
        {run > 0 && <Tour key={run} steps={steps} replay onClose={() => setRun(0)} />}
      </SidebarStoreContext.Provider>
    </TourContext.Provider>
  );
}
