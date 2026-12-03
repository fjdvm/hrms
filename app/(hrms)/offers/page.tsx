import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { StatusTabs } from "@/components/ui/status-tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CELL, HEAD, InfoNote, PAGE, PageHeader, PersonCell, TABLE_PANEL } from "@/components/hiring/parts";
import { OFFER_TABS, OfferError, type OfferPage } from "@/lib/offers";
import { OFFER_BADGE, formatOfferDate, formatPeso, formatWaiting, isOverdue, offerTabFromParam, offersHref } from "@/lib/offer-view";
import { offersForRequest } from "@/lib/portal/offers";
import { requireModule } from "@/lib/portal/staff";

const dash = (value: string | null) => value ?? "—";

export default async function Page({ searchParams }: PageProps<"/offers">) {
  await requireModule("Offers");
  const { tab: param } = await searchParams;
  const tab = offerTabFromParam(Array.isArray(param) ? param[0] : param);

  let result: OfferPage;
  try {
    result = await (await offersForRequest()).list(tab);
  } catch (error) {
    if (!(error instanceof OfferError)) throw error;
    return (
      <div className={PAGE}>
        <PageHeader title="Offers" subtitle={" "} />
        <Card className="rounded-xl shadow-none">
          <p role="alert" className="p-xl text-center text-destructive">Offers could not be loaded. Please try again in a moment.</p>
        </Card>
      </div>
    );
  }
  const { rows, counts, waiting } = result;
  const now = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });

  return (
    <div className={PAGE}>
      <PageHeader title="Offers" subtitle={formatWaiting(waiting)}>
        <Button asChild className="h-auto rounded-lg px-[14px] py-[9px] font-medium shadow-none">
          <Link href="/offers/new">New offer</Link>
        </Button>
      </PageHeader>
      <StatusTabs label="Status" active={tab} tabs={OFFER_TABS.map((name) => ({ key: name, label: name, count: counts[name], href: offersHref(name) }))} />
      <div className={TABLE_PANEL}>
        {rows.length === 0 ? (
          <p className="p-xl text-center text-muted-foreground">{tab === "All" ? "No offers yet." : `No ${tab.toLowerCase()} offers.`}</p>
        ) : (
          <Table className="min-w-[1000px]">
            <TableHeader>
              <TableRow className="border-border-subtle hover:bg-transparent">
                <TableHead className={`${HEAD}`}>Applicant</TableHead>
                <TableHead className={`${HEAD}`}>Role</TableHead>
                <TableHead className={`${HEAD}`}>Monthly salary</TableHead>
                <TableHead className={`${HEAD}`}>Start date</TableHead>
                <TableHead className={`${HEAD}`}>Sent</TableHead>
                <TableHead className={`${HEAD}`}>Reply by</TableHead>
                <TableHead className={HEAD}>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((offer) => (
                <TableRow key={offer.id} className="relative border-border-subtle">
                  <TableCell className={CELL}>
                                    <PersonCell name={offer.applicantName} subtitle={offer.applicantEmail} href={offer.status === "Draft" ? `/offers/${offer.id}/edit` : `/offers/${offer.id}`} />
                  </TableCell>
                  <TableCell className={CELL}>{offer.role}</TableCell>
                  <TableCell className={CELL}>{formatPeso(offer.monthlySalary)}</TableCell>
                  <TableCell className={CELL}>{formatOfferDate(offer.startDate)}</TableCell>
                  <TableCell className={`${CELL} ${offer.sentAt ? "" : "text-muted-foreground"}`}>
                    {dash(offer.sentAt ? formatOfferDate(offer.sentAt) : null)}
                  </TableCell>
                  <TableCell className={`${CELL} ${offer.replyBy ? "" : "text-muted-foreground"}`}>
                    {dash(offer.replyBy ? formatOfferDate(offer.replyBy) : null)}
                  </TableCell>
                  <TableCell className={CELL}>
                    <span className="flex items-center justify-end gap-xs">
                      <Badge variant={OFFER_BADGE[offer.status]}>{offer.status}</Badge>
                      {isOverdue(offer.status, offer.replyBy, now) && <Badge variant="destructive">Overdue</Badge>}
                    </span>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        <div className="py-3">
          <InfoNote>
            When an offer is accepted, the applicant moves to Hired and their
            details carry over to the employee record.
          </InfoNote>
        </div>
      </div>
    </div>
  );
}
