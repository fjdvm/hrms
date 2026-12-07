import type { OnboardingRow } from "./employees";

/** The rules of Onboarding row selection. Pure, so each is tested without a screen. */
export type SelectableHire = Pick<OnboardingRow, "id" | "position" | "actions">;

/** Only a hire who still needs an account can be picked: the server offers "request" on exactly those rows, and only to Staff who may act. */
export const isSelectable = (row: Pick<OnboardingRow, "actions">) => row.actions.includes("request");
export const selectableIds = (rows: SelectableHire[]) => rows.filter(isSelectable).map((row) => row.id);

/** The picked hires that are still in the current view. Ones filtered away are not counted and not acted on. */
export const pickedInView = <T extends SelectableHire>(rows: T[], picked: ReadonlySet<number>): T[] => rows.filter((row) => isSelectable(row) && picked.has(row.id));

export type HeaderState = boolean | "indeterminate";
/** The header checkbox: on when every selectable hire in view is picked, mixed when some are, off otherwise (and off when nothing can be picked). */
export function headerState(rows: SelectableHire[], picked: ReadonlySet<number>): HeaderState {
  const ids = selectableIds(rows);
  const count = ids.filter((id) => picked.has(id)).length;
  return count === 0 ? false : count === ids.length ? true : "indeterminate";
}

/** The header checkbox picks every selectable hire in view, or clears them when all are already picked. Hires outside the view stay as they were. */
export function toggleAll(rows: SelectableHire[], picked: ReadonlySet<number>): Set<number> {
  const next = new Set(picked);
  const ids = selectableIds(rows);
  const all = ids.length > 0 && ids.every((id) => picked.has(id));
  for (const id of ids) { if (all) next.delete(id); else next.add(id); }
  return next;
}

export function toggleOne(picked: ReadonlySet<number>, id: number, on: boolean): Set<number> {
  const next = new Set(picked);
  if (on) next.add(id); else next.delete(id);
  return next;
}

/** "Branch Cashier 2 · Production Staff 1": positions of the picked hires, most first, then by name. */
export function positionSummary(rows: SelectableHire[]): string {
  const counts = new Map<string, number>();
  for (const row of rows) counts.set(row.position, (counts.get(row.position) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([position, count]) => `${position} ${count}`).join(" · ");
}
