const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parts(date: string): { year: number; month: number; day: number } | null {
  const match = DATE.exec(date);
  return match ? { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) } : null;
}

/**
 * A period as "1 – 27 Nov" (or "1 – 27 Nov 2026" with the year), keeping both months when it crosses one: "28 Oct – 27 Nov".
 * A period of one day is that day alone. A bad or missing date reads as an em dash, never as a wrong date.
 */
export function periodLabel(from: string | null, to: string | null, withYear = false): string {
  const a = from ? parts(from) : null, b = to ? parts(to) : null;
  if (!a || !b) return "—";
  const year = withYear ? ` ${b.year}` : "";
  if (a.year !== b.year) return `${a.day} ${MONTHS[a.month - 1]} ${a.year} – ${b.day} ${MONTHS[b.month - 1]} ${b.year}`;
  if (a.month === b.month && a.day === b.day) return `${b.day} ${MONTHS[b.month - 1]}${year}`;
  if (a.month === b.month) return `${a.day} – ${b.day} ${MONTHS[b.month - 1]}${year}`;
  return `${a.day} ${MONTHS[a.month - 1]} – ${b.day} ${MONTHS[b.month - 1]}${year}`;
}

/** "5 Dec, 2:41 PM" from a Manila-local "YYYY-MM-DD HH:mm" as the read gives it. */
export function importedLabel(stamp: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(stamp);
  if (!match) return "—";
  const hour = Number(match[4]);
  return `${Number(match[3])} ${MONTHS[Number(match[2]) - 1]}, ${hour % 12 || 12}:${match[5]} ${hour < 12 ? "AM" : "PM"}`;
}
