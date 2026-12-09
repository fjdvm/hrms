import { isPosRole } from "./pos-roles";
import { matchKey } from "./validators/text";
import { key } from "./account-request-form";
import type { AccountRequestOptions } from "./portal/account-requests";

/** The POS Modules each POS role starts an Account request with. HR can still tick or untick any of them before sending. */
export const POS_ROLE_MODULES: Record<string, string[]> = {
  "cashier": ["Sales Processing", "Order Management"],
  "pos manager": ["Sales Processing", "Order Management", "Product Management", "Stock Management", "Sales Report"],
  "general manager": ["Location Management", "Order Management", "Sales Report"],
};

/**
 * The Module keys to tick for an Employee's position: for a POS role, the Modules of its set that the Portal lists, taken from the POS system when
 * the Portal has one (several systems can name a Module the same way). Any other position starts with nothing ticked.
 */
export function modulesForPosition(position: string | null | undefined, options: AccountRequestOptions): Set<string> {
  if (!isPosRole(position)) return new Set();
  const wanted = new Set((POS_ROLE_MODULES[matchKey(position!)] ?? []).map(matchKey));
  const posSystems = options.systems.filter((system) => /(^|[^a-z0-9])pos([^a-z0-9]|$)/.test(matchKey(system.name)));
  const pool = (posSystems.length ? posSystems : options.systems).flatMap((system) => system.modules);
  return new Set(pool.filter((module) => wanted.has(matchKey(module.name))).map((module) => key(module.id)));
}
