import { Suspense } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { TourGate } from "@/components/tour/tour-gate";
import { getShell } from "@/lib/portal/staff";

async function Shell({ children }: { children: React.ReactNode }) {
  const { staff, permittedPages, tourEligible } = await getShell();

  return (
    <>
      <AppShell staff={staff} permittedPages={permittedPages}>
        {children}
      </AppShell>
      {/* Only a Staff member the Portal marked tour-eligible gets anything here; the seen state is read behind its own Suspense, so no page waits for it. */}
      {tourEligible && (
        <Suspense fallback={null}>
          <TourGate staffId={staff.id ?? staff.username} permittedPages={permittedPages} />
        </Suspense>
      )}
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
