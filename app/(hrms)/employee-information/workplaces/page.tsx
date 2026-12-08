import { Suspense } from "react";
import { Card } from "@/components/ui/card";
import { PAGE, PageHeader } from "@/components/hiring/parts";
import { AddWorkplace } from "@/components/workplaces/add-workplace";
import { WorkplacesTable } from "@/components/workplaces/workplaces-table";
import { WorkplacesBodySkeleton } from "@/components/workplaces/workplaces-skeleton";
import { workplacesForRequest } from "@/lib/portal/workplaces";
import { requireModule } from "@/lib/portal/staff";
import { WorkplaceError } from "@/lib/workplaces/service";

const SUBTITLE = "Stores and bazaars come from the POS and are read-only here. Other sites, such as the main kitchen or an office, are managed in HRMS.";

/** Everything that waits for the database sits here, behind the Suspense skeleton; the title and button are already on screen. */
async function Body() {
  let rows: Awaited<ReturnType<Awaited<ReturnType<typeof workplacesForRequest>>["list"]>>;
  try {
    rows = await (await workplacesForRequest()).list();
  } catch (error) {
    if (!(error instanceof WorkplaceError)) throw error;
    return (
      <Card className="rounded-xl shadow-none">
        <p role="alert" className="p-xl text-center text-destructive">Workplaces could not be loaded. Please try again in a moment.</p>
      </Card>
    );
  }
  return <WorkplacesTable rows={rows} />;
}

export default async function Page() {
  await requireModule("Employee Information");
  return (
    <div className={PAGE}>
      <PageHeader title="Workplaces" subtitle={SUBTITLE}><AddWorkplace /></PageHeader>
      <Suspense fallback={<WorkplacesBodySkeleton />}><Body /></Suspense>
    </div>
  );
}
