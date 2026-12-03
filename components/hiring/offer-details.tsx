import { Card } from "@/components/ui/card";
import { CardTitle } from "@/components/hiring/parts";
import type { OfferDetail } from "@/lib/offers";
import { formatOfferDate, formatPeso } from "@/lib/offer-view";

export const dayTime = (date: Date) => `${date.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Manila" })} · ${date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" })}`;

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-[3px]">
      <dt className="text-xs font-medium text-zinc-500">{label}</dt>
      <dd className="break-words text-sm text-foreground">{value}</dd>
    </div>
  );
}

export function OfferDetailsCard({ offer, overdue }: { offer: OfferDetail; overdue: boolean }) {
  return (
    <Card className="flex flex-col gap-[14px] rounded-xl px-[20px] py-[18px] shadow-none">
      <CardTitle>Offer details</CardTitle>
      <dl className="grid grid-cols-3 gap-x-[16px] gap-y-[14px]">
        <Field label="Monthly salary" value={formatPeso(offer.monthlySalary)} />
        <Field label="Start date" value={formatOfferDate(offer.startDate)} />
        <Field label="Employment type" value={offer.employmentType} />
        <Field label="Schedule" value={offer.schedule} />
        <Field label="Probation" value={offer.probation} />
        <Field label="Reports to" value={offer.reportsTo} />
        {offer.replyBy && (
          <>
            <Field label="Reply by" value={`${formatOfferDate(offer.replyBy)}${overdue ? " · overdue" : ""}`} />
            <Field label="Reply received" value={offer.repliedAt ? dayTime(offer.repliedAt) : "Not yet"} />
            <Field label="Offer sent" value={offer.sentAt ? formatOfferDate(offer.sentAt) : "Not yet"} />
          </>
        )}
      </dl>
    </Card>
  );
}
