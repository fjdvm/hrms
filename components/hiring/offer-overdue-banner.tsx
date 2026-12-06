import { AlertTriangle } from "lucide-react";
import { ExtendDeadline } from "@/components/hiring/extend-deadline";
import { ForfeitOffer } from "@/components/hiring/forfeit-offer";
import { latestExtension, plural } from "@/lib/offer-deadline";
import { formatShortDate } from "@/lib/offer-view";
import type { OfferChecklist, OfferDetail } from "@/lib/offers";

/** Shown only on an Accepted Offer whose documents are past due: the days overdue, how many are in, and the two things HR can do. */
export function OfferOverdueBanner({ offer, checklist, today }: { offer: OfferDetail; checklist: OfferChecklist; today: string }) {
  const { deadline } = checklist;
  if (!deadline.overdue || !deadline.dueDate) return null;
  const first = offer.applicantName.trim().split(/\s+/)[0] || offer.applicantName;
  const canExtend = deadline.extension === null && latestExtension(deadline.dueDate, today) !== null;
  const advice = deadline.extension
    ? "The one extension was already used. You can forfeit the offer."
    : canExtend ? "You can give one extension of up to 7 days, or forfeit the offer."
    : "The deadline passed too long ago to extend. You can forfeit the offer.";
  return (
    <div role="region" aria-label="Documents overdue" className="flex items-center gap-[16px] rounded-xl border border-amber-200 bg-amber-50 px-[16px] py-[14px] text-amber-800">
      <AlertTriangle aria-hidden className="size-5 shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col gap-[2px]">
        <p className="text-sm font-semibold">Documents are {plural(deadline.daysOverdue, "day")} overdue</p>
        <p className="text-[13px]">{first}’s documents were due {formatShortDate(deadline.dueDate)} ({checklist.submitted} of {checklist.total} submitted). {advice}</p>
      </div>
      {canExtend && <ExtendDeadline offerId={offer.id} applicantName={offer.applicantName} role={offer.role} dueDate={deadline.dueDate} today={today} />}
      <ForfeitOffer offerId={offer.id} applicantName={offer.applicantName} role={offer.role} startDate={offer.startDate}
        submitted={checklist.submitted} total={checklist.total} dueDate={deadline.dueDate} daysOverdue={deadline.daysOverdue} extensionUsed={deadline.extension !== null} />
    </div>
  );
}
