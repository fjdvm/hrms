// How a resignation reads on the Employee page: the header chip, the banner and the history and Activity lines. No database or server imports.
import { formatShortDate } from "./offer-view";
import { cancelDeadline, canCancel, canChangeLastDay, daysLeft } from "./resignation-dates";
import { resignationDay, type ResignationSummary } from "./resignation-terms";

/** The active resignation of an Employee, if any (the list is newest first and holds at most one Active). */
export const activeResignation = (resignations: ResignationSummary[]) => resignations.find((item) => item.status === "Active");

/** "Resigning · last day 31 Dec", the chip beside the status. */
export const resigningChip = (lastWorkingDay: string) => `Resigning · last day ${formatShortDate(lastWorkingDay)}`;

export const bannerTitle = (lastWorkingDay: string) => `Resignation recorded · last working day ${resignationDay(lastWorkingDay)}`;

/** The banner's sentence: when the status switches, until when it can be cancelled, and the letter on record. */
export function bannerBody(resignation: Pick<ResignationSummary, "lastWorkingDay" | "letterFileName">, firstName: string, today: string): string {
  const last = formatShortDate(resignation.lastWorkingDay);
  const cancel = canCancel(resignation.lastWorkingDay, today)
    ? `${firstName} can cancel until ${formatShortDate(cancelDeadline(resignation.lastWorkingDay))}.`
    : `Cancelling closed on ${formatShortDate(cancelDeadline(resignation.lastWorkingDay))}.`;
  return `Status switches to Resigned at the end of ${last} (Manila time). ${cancel} Letter on record: ${resignation.letterFileName}.`;
}

/** Which banner buttons are still available on this Manila date. */
export const bannerActions = (resignation: Pick<ResignationSummary, "lastWorkingDay">, today: string) => ({
  changeLastDay: canChangeLastDay(resignation.lastWorkingDay, today),
  cancel: canCancel(resignation.lastWorkingDay, today),
});

/** "31 Dec 2026 · 26 days left" in the cancel dialog's summary. */
export function lastDayWithDaysLeft(lastWorkingDay: string, today: string): string {
  const left = daysLeft(lastWorkingDay, today);
  return `${resignationDay(lastWorkingDay)} · ${left === 0 ? "today" : `${left} ${left === 1 ? "day" : "days"} left`}`;
}

/** The Employment history lines for resignations: each recorded one, and each cancelled one, kept for good. */
export function resignationHistory(resignations: ResignationSummary[]): { key: string; title: string; detail: string; meta: string; at: string }[] {
  return resignations.flatMap((item) => [
    { key: `r-${item.id}`, title: item.status === "Cancelled" ? "Resignation (cancelled later)" : item.status === "Completed" ? "Resignation completed" : "Resignation recorded",
      detail: `Received ${resignationDay(item.receivedOn)} · last working day ${resignationDay(item.lastWorkingDay)}`, meta: `Recorded by ${item.recordedByName}`, at: item.recordedAt },
    ...(item.status === "Cancelled" && item.cancelledAt ? [{ key: `c-${item.id}`, title: "Resignation cancelled", detail: item.cancelRemark ?? "",
      meta: `Recorded by ${item.cancelledByName ?? "HR"}`, at: item.cancelledAt }] : []),
  ]);
}

const EVENTS: Record<string, (value: Record<string, unknown>) => string> = {
  recorded: (value) => `Resignation recorded, last working day ${resignationDay(String(value.lastWorkingDay))}`,
  lastDayChanged: (value) => `Last working day changed to ${resignationDay(String(value.lastWorkingDay))}`,
  cancelled: () => "Resignation cancelled",
  completed: () => "Resignation completed: status switched to Resigned after the last working day",
};

/** The Activity sentence for a `resignation` row. It carries the dates only: the reason is never on the row. */
export function describeResignationActivity(newValue: unknown): string {
  const value = (newValue && typeof newValue === "object" ? newValue : {}) as Record<string, unknown>;
  return EVENTS[String(value.event)]?.(value) ?? "Resignation updated";
}
