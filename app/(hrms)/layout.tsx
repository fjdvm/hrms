import { Suspense } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { TourProvider } from "@/components/tour/tour-provider";
import { TourGate } from "@/components/tour/tour-gate";
import { getShell } from "@/lib/portal/staff";

/** Only a tour-eligible account gets the provider the profile card replays the tour through; everyone else renders the shell as it was. */
function Tourable({ eligible, permittedPages, children }: { eligible: boolean; permittedPages: string[]; children: React.ReactNode }) {
  return eligible ? <TourProvider permittedPages={permittedPages}>{children}</TourProvider> : <>{children}</>;
}

async function Shell({ children }: { children: React.ReactNode }) {
  const { staff, permittedPages, tourEligible } = await getShell();

  return (
    <>
      <Tourable eligible={tourEligible} permittedPages={permittedPages}>
        <AppShell staff={staff} permittedPages={permittedPages}>
          {children}
        </AppShell>
        {/* Only a Staff member the Portal marked tour-eligible gets anything here; the seen state is read behind its own Suspense, so no page waits for it. */}
        {tourEligible && (
          <Suspense fallback={null}>
            <TourGate staffId={staff.id ?? staff.username} permittedPages={permittedPages} />
          </Suspense>
        )}
      </Tourable>
    </>
  );
}

export default function HrmsLayout({ children }: LayoutProps<"/">) {
  return (
    <Suspense>
      <Shell>{children}</Shell>
    </Suspense>
  );
}
