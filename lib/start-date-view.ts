// How the Start date history reads. Pure, so the dialog and its tests share it.
import { formatEmployeeDate } from "./employee-view";
import type { StartDateHistoryEntry } from "./start-date-change";

const dayMonth = (date: string) => formatEmployeeDate(date).replace(/ \d{4}$/, "");

/** "5 Dec 2026, 2:14 PM" in Manila time, from a database timestamp. */
export function changeStamp(value: string): string {
  const at = new Date(value.replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00"));
  if (Number.isNaN(at.getTime())) return "";
  return at.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Manila" })
    .replace(/\b(am|pm)\b/, (meridiem) => meridiem.toUpperCase());
}

/** The line under an entry's date: where it moved from and the probation end it came with. The original entry says where it came from. */
export function entryContext(entry: StartDateHistoryEntry): string {
  if (entry.original) return "Original start date, from the accepted offer";
  const from = entry.previousStartDate ? `from ${dayMonth(entry.previousStartDate)}` : "";
  const probation = entry.probationEnd ? `probation ends ${formatEmployeeDate(entry.probationEnd)}` : "";
  return [from, probation].filter(Boolean).join(" · ");
}

/** What the original entry says in place of a remark. */
export const originalNote = (entry: StartDateHistoryEntry) => `Offer accepted ${formatEmployeeDate(entry.occurredAt)}.`;

export const changesLabel = (count: number) => `${count} change${count === 1 ? "" : "s"}`;
export const changedTimes = (count: number) => `Changed ${count} time${count === 1 ? "" : "s"} so far`;
