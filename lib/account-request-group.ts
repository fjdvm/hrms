import type { OnboardingRow } from "./employees";
import type { PortalRole } from "./portal/account-requests";

/** The hires the bulk dialog works with: what the Onboarding row already carries. */
export type BulkHire = Pick<OnboardingRow, "id" | "name" | "initials" | "employeeNumber" | "position" | "startDate" | "workEmail">;
export type PositionGroup = { key: string; position: string; hires: BulkHire[] };

/** A position compared without case or spacing, so "Branch  Cashier" and "branch cashier" are the same one. */
export const positionKey = (position: string) => position.trim().replace(/\s+/gu, " ").toLowerCase();

/**
 * The Portal Role that carries the same name as a position, ignoring case and spacing. Only an exact, single match is chosen for the Staff
 * member: none, or more than one, leaves the Role for them to pick.
 */
export function matchRole(position: string, roles: PortalRole[]): PortalRole | undefined {
  const found = roles.filter((role) => positionKey(role.name) === positionKey(position));
  return found.length === 1 ? found[0] : undefined;
}

/** Oldest start date first, then name, then id, so the same picks always send in the same order. */
export const byStart = (a: Pick<BulkHire, "id" | "name" | "startDate">, b: Pick<BulkHire, "id" | "name" | "startDate">) =>
  a.startDate.localeCompare(b.startDate) || a.name.localeCompare(b.name) || a.id - b.id;

/** One group per position, in the order each position first appears; inside a group the hires who start soonest come first. */
export function groupByPosition(hires: BulkHire[]): PositionGroup[] {
  const groups = new Map<string, PositionGroup>();
  for (const hire of hires) {
    const key = positionKey(hire.position);
    const group = groups.get(key) ?? { key, position: hire.position.trim(), hires: [] };
    group.hires.push(hire);
    groups.set(key, group);
  }
  return [...groups.values()].map((group) => ({ ...group, hires: [...group.hires].sort(byStart) }));
}

/** A selection row that carries everything the bulk dialog shows (the real page always does; a bare row in a test may not). */
export const isBulkHire = <T extends Partial<BulkHire>>(row: T): row is T & BulkHire =>
  typeof row.id === "number" && [row.name, row.initials, row.employeeNumber, row.position, row.startDate, row.workEmail].every((value) => typeof value === "string");
