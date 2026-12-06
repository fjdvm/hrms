// The date rules of a resignation: the default last working day, when it can still be changed and when it can no longer be cancelled.
// Every date is a Manila calendar date (`YYYY-MM-DD`); `today` is passed in so tests can inject a clock. No database or server imports.
import { addDays, daysBetween } from "./offer-deadline";

/** A last working day defaults to this many days after the resignation is received; HR can change it. */
export const NOTICE_DAYS = 30;
/** Cancelling is accepted up to this many calendar days before the last working day, and refused after. */
export const CANCEL_CUTOFF_DAYS = 10;

export const defaultLastWorkingDay = (receivedOn: string) => addDays(receivedOn, NOTICE_DAYS);
/** The last Manila date on which the cancellation can still be recorded. */
export const cancelDeadline = (lastWorkingDay: string) => addDays(lastWorkingDay, -CANCEL_CUTOFF_DAYS);
export const canCancel = (lastWorkingDay: string, today: string) => today <= cancelDeadline(lastWorkingDay);
/** The last working day is editable until it arrives. */
export const canChangeLastDay = (lastWorkingDay: string, today: string) => today < lastWorkingDay;
/** Whole days from today to the last working day (0 on the day itself). */
export const daysLeft = (lastWorkingDay: string, today: string) => Math.max(0, daysBetween(today, lastWorkingDay));
/** The nightly job switches an Employee to Resigned once their last working day is in the past. */
export const isDueToResign = (lastWorkingDay: string, today: string) => lastWorkingDay < today;
