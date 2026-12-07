import { expect, it } from "vitest";
import { groupByPosition, isBulkHire, matchRole, positionKey, type BulkHire } from "@/lib/account-request-group";

const roles = [{ id: "r1", name: "Branch Cashier", moduleIds: ["m1"] }, { id: "r2", name: "Cook", moduleIds: [] }, { id: "r3", name: "cook ", moduleIds: [] }];
const hire = (id: number, position: string, startDate: string, name = `Hire ${id}`): BulkHire => ({ id, name, initials: "H", employeeNumber: `BR-${id}`, position, startDate, workEmail: "" });

it("matches a Role only on the exact position name, ignoring case and spacing", () => {
  expect(positionKey("  Branch   CASHIER ")).toBe("branch cashier");
  expect(matchRole("branch  cashier", roles)?.id).toBe("r1");
  expect(matchRole("BRANCH CASHIER", roles)?.id).toBe("r1");
});

it("chooses nothing when no Role matches, when only part matches, or when more than one Role matches", () => {
  expect(matchRole("Production Staff", roles)).toBeUndefined();
  expect(matchRole("Cashier", roles)).toBeUndefined();
  expect(matchRole("Branch Cashier Lead", roles)).toBeUndefined();
  expect(matchRole("Cook", roles)).toBeUndefined(); // "Cook" and "cook " are two Roles
  expect(matchRole("", roles)).toBeUndefined();
});

it("groups by position (ignoring case and spacing) in first-seen order, hires with the oldest start date first", () => {
  const groups = groupByPosition([hire(1, "Branch Cashier", "2026-12-05"), hire(2, "Cook", "2026-12-01"), hire(3, "branch  cashier", "2026-12-02"), hire(4, "Branch Cashier", "2026-12-02", "Aaa")]);
  expect(groups.map((g) => [g.position, g.hires.map((h) => h.id)])).toEqual([["Branch Cashier", [4, 3, 1]], ["Cook", [2]]]);
  expect(groupByPosition([])).toEqual([]);
});

it("knows a selection row that carries everything the dialog shows", () => {
  expect(isBulkHire(hire(1, "Cook", "2026-12-01"))).toBe(true);
  expect(isBulkHire({ id: 1, position: "Cook" })).toBe(false);
});
