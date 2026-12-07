// How a Portal access notice reads on the Employee page. No database or server imports.
import type { ActiveNotice } from "./portal-access-notice";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** An instant as "5 Dec 2026", the Manila day. */
export function manilaDay(instant: string): string {
  const [year, month, day] = new Date(instant).toLocaleDateString("en-CA", { timeZone: "Asia/Manila" }).split("-").map(Number);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

export const noticeChip = (notice: Pick<ActiveNotice, "state">) => notice.state === "scheduled" ? "Portal access ending" : "Portal access suspended";

/** "Portal access suspended by Jude Nitram on 5 Dec 2026 · Reason: Suspended". */
export function noticeTitle(notice: ActiveNotice): string {
  const day = manilaDay(notice.cutOffAt ?? notice.occurredAt);
  const lead = notice.state === "scheduled" ? `Portal access set to end by ${notice.actor} on ${day}` : `Portal access suspended by ${notice.actor} on ${day}`;
  return notice.reason ? `${lead} · Reason: ${notice.reason}` : lead;
}

/** The status never changes by itself: this says so and what HR can do next. */
export const noticeBody = (notice: Pick<ActiveNotice, "state">) =>
  `${notice.state === "scheduled" ? "The Portal will block sign-in at the cut-off." : "The Portal blocked sign-in at the cut-off."} Employee status is unchanged: decide whether to continue, record a resignation or set Terminated.`;
