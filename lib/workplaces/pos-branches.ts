/** One POS store or bazaar, as the POS lists it (`GET /api-pos/integrations/hrms/branches` and the change call's `branches`). */
export type PosBranch = { branchId: number; branchName: string; branchType: "Store" | "Bazaar"; isActive: boolean };

export class PosBranchListError extends Error {}

const KEYS = ["branchId", "branchName", "branchType", "isActive"];
const reject = (what: string): never => { throw new PosBranchListError(what); };

/**
 * Validates the POS list strictly. Any problem rejects the whole list, so nothing is half applied: a branch id that is not a positive whole
 * number or is repeated, a name that is empty, over 100 characters or repeated (ignoring case and spacing), a type that is not Store or Bazaar,
 * a flag that is not a boolean, or any field that should not be there. The Commissary is never listed by the POS, so it is refused here too.
 */
export function parsePosBranches(body: unknown): PosBranch[] {
  if (!Array.isArray(body)) return reject("the list is not an array");
  const ids = new Set<number>();
  const names = new Set<string>();
  return body.map((row: unknown) => {
    if (!row || typeof row !== "object" || Array.isArray(row)) return reject("a row is not an object");
    const entry = row as Record<string, unknown>;
    if (Object.keys(entry).some((key) => !KEYS.includes(key))) return reject("a row has an unexpected field");
    const { branchId, branchName, branchType, isActive } = entry;
    if (typeof branchId !== "number" || !Number.isSafeInteger(branchId) || branchId < 1 || ids.has(branchId)) return reject("unexpected branchId");
    if (typeof branchName !== "string" || branchName.trim() === "" || branchName.trim().length > 100) return reject("unexpected branchName");
    if (branchType !== "Store" && branchType !== "Bazaar") return reject("unexpected branchType");
    if (typeof isActive !== "boolean") return reject("unexpected isActive");
    const key = branchName.trim().toLowerCase();
    if (names.has(key)) return reject("a branch name is repeated");
    ids.add(branchId);
    names.add(key);
    return { branchId, branchName: branchName.trim(), branchType, isActive };
  });
}
