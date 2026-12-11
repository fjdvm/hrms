import { expect, it } from "vitest";
import { checkBulkDraft, chooseGroupRole, groupProblems, isGroupReady, sendableCount, setGroupModules, setHireField, startDraft, toBulkInput, withoutSent } from "@/lib/account-request-bulk-form";
import { groupByPosition, type BulkHire } from "@/lib/account-request-group";

const options = {
  roles: [{ id: 1, name: "Branch Cashier", moduleIds: [10, 12] }, { id: 2, name: "Staff/Employee", moduleIds: [11] }],
  systems: [{ id: "s", name: "HRMS", modules: [{ id: 10, name: "Orders" }, { id: 11, name: "Inventory" }, { id: 12, name: "Customers" }] }],
};
const hire = (id: number, position: string, startDate = "2026-12-01"): BulkHire => ({ id, name: `Hire ${id}`, initials: "H", employeeNumber: `BR-${id}`, position, startDate, workEmail: `h${id}@brenraphaels.ph` });
const groups = groupByPosition([hire(1, "Branch Cashier"), hire(2, "Branch Cashier", "2026-12-04"), hire(3, "Production Staff")]);

it("chooses the Role from an exact position match with its template Modules, and leaves a group with no match unchosen", () => {
  const draft = startDraft(undefined, groups, options);
  expect(draft.groups["branch cashier"]).toMatchObject({ roleId: "1", matched: true });
  expect([...draft.groups["branch cashier"].moduleKeys].sort()).toEqual(["10", "12"]);
  expect(draft.groups["production staff"]).toMatchObject({ roleId: "", matched: false });
  expect(draft.groups["production staff"].moduleKeys.size).toBe(0);
  expect(draft.hires[2]).toEqual({ workEmail: "h2@brenraphaels.ph", neededFrom: "2026-12-04" });
});

it("choosing another Role replaces that group's Modules with its template, and edits touch only that group", () => {
  let draft = startDraft(undefined, groups, options);
  draft = chooseGroupRole(draft, "production staff", "2", options);
  expect(draft.groups["production staff"]).toMatchObject({ roleId: "2", matched: false });
  expect([...draft.groups["production staff"].moduleKeys]).toEqual(["11"]);
  draft = setGroupModules(draft, "branch cashier", new Set(["10"]));
  expect([...draft.groups["branch cashier"].moduleKeys]).toEqual(["10"]);
  expect(draft.groups["branch cashier"].matched).toBe(true);
  expect([...draft.groups["production staff"].moduleKeys]).toEqual(["11"]);
});

it("a group with no Role, or no Module, is not ready and nothing in it is sent; other groups are unaffected", () => {
  const draft = startDraft(undefined, groups, options);
  expect(groupProblems(draft.groups["production staff"]).roleId).toMatch(/Nothing in this group is sent/);
  expect(isGroupReady(draft.groups["production staff"])).toBe(false);
  expect(isGroupReady(draft.groups["branch cashier"])).toBe(true);
  expect(sendableCount(groups, draft)).toBe(2);
  const noModules = setGroupModules(draft, "branch cashier", new Set());
  expect(groupProblems(noModules.groups["branch cashier"]).moduleIds).toMatch(/at least one Module/);
  expect(sendableCount(groups, noModules)).toBe(0);
  expect(checkBulkDraft(groups, noModules).ok).toBe(false);
  const input = toBulkInput(groups, draft, options);
  expect(input.groups).toHaveLength(1);
  expect(input.groups[0]).toMatchObject({ roleId: 1, moduleIds: [10, 12], hires: [{ employeeId: 1 }, { employeeId: 2 }] });
});

it("checks each hire's email and date in ready groups with the single dialog's messages", () => {
  let draft = startDraft(undefined, groups, options);
  draft = setHireField(setHireField(draft, 2, "workEmail", " "), 1, "neededFrom", "");
  const checked = checkBulkDraft(groups, draft);
  expect(checked.ok).toBe(false);
  expect(checked.hires).toEqual({ 1: { neededFrom: "Enter a valid date." }, 2: { workEmail: "Enter the work email." } });
  expect(checkBulkDraft(groups, startDraft(undefined, groups, options)).ok).toBe(true);
});

it("builds the payload with the Portal's own ids, trimmed emails and the one note only when typed", () => {
  const draft = { ...setHireField(startDraft(undefined, groups, options), 1, "workEmail", "  new@brenraphaels.ph "), note: "  Start this week " };
  const input = toBulkInput(groups, draft, options);
  expect(input.note).toBe("Start this week");
  expect(input.groups[0].hires[0]).toEqual({ employeeId: 1, workEmail: "new@brenraphaels.ph", neededFrom: "2026-12-01" });
  expect(toBulkInput(groups, { ...draft, note: "   " }, options)).not.toHaveProperty("note");
});

it("a retry keeps what was typed and only adds what is missing", () => {
  const first = setHireField(startDraft(undefined, groups, options), 3, "workEmail", "fixed@brenraphaels.ph");
  const again = startDraft(first, groupByPosition([hire(3, "Production Staff")]), options);
  expect(again.hires[3].workEmail).toBe("fixed@brenraphaels.ph");
});

it("sent hires leave the selection and Not sent hires stay", () => {
  expect([...withoutSent(new Set([1, 2, 3]), [1, 3])]).toEqual([2]);
  expect([...withoutSent(new Set([1, 2]), [])]).toEqual([1, 2]);
});

it("a Role limited to one System starts with only that System's template Modules", () => {
  const limited = {
    roles: [{ id: 5, name: "Cashier", moduleIds: [10, 20] }],
    systems: [{ id: "h", name: "HRMS", modules: [{ id: 10, name: "Orders" }] }, { id: "p", name: "POS", modules: [{ id: 20, name: "Sales Processing" }] }],
  };
  const cashiers = groupByPosition([hire(1, "Cashier")]);
  const draft = startDraft(undefined, cashiers, limited);
  expect([...draft.groups["cashier"].moduleKeys]).toEqual(["20"]);
  expect([...chooseGroupRole(draft, "cashier", "5", limited).groups["cashier"].moduleKeys]).toEqual(["20"]);
});
