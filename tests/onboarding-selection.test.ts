import { expect, it } from "vitest";
import { headerState, isSelectable, pickedInView, positionSummary, selectableIds, toggleAll, toggleOne } from "@/lib/onboarding-selection";

const hire = (id: number, position: string, actions: string[] = ["request", "no-account-needed"]) => ({ id, position, actions: actions as never });
const view = [hire(1, "Cashier"), hire(2, "Cashier"), hire(3, "Cook"), hire(4, "Cook", ["remind", "cancel"]), hire(5, "Cook", []), hire(6, "Cook", ["undo-no-account-needed"])];

it("only a hire the server offers Request on can be picked", () => {
  expect(view.map(isSelectable)).toEqual([true, true, true, false, false, false]);
  expect(selectableIds(view)).toEqual([1, 2, 3]);
});

it("the header picks every selectable hire in view, then clears them, leaving hires outside the view alone", () => {
  const outside = new Set([99]);
  const all = toggleAll(view, outside);
  expect([...all].sort((a, b) => a - b)).toEqual([1, 2, 3, 99]);
  expect([...toggleAll(view, all)]).toEqual([99]);
  expect([...toggleAll(view, new Set([1]))].sort((a, b) => a - b)).toEqual([1, 2, 3]); // some picked: the header completes the set
});

it("the header shows on, mixed or off, and off when nothing can be picked", () => {
  expect(headerState(view, new Set())).toBe(false);
  expect(headerState(view, new Set([1]))).toBe("indeterminate");
  expect(headerState(view, new Set([1, 2, 3]))).toBe(true);
  expect(headerState([hire(5, "Cook", [])], new Set([5]))).toBe(false);
  expect(headerState([], new Set())).toBe(false);
});

it("a Position filter narrows the view, so the header respects it", () => {
  const cashiers = view.filter((h) => h.position === "Cashier");
  expect([...toggleAll(cashiers, new Set())].sort()).toEqual([1, 2]);
  expect(headerState(cashiers, new Set([1, 2]))).toBe(true);
});

it("toggles one hire on and off without touching the set it was given", () => {
  const start = new Set([1]);
  expect([...toggleOne(start, 2, true)]).toEqual([1, 2]);
  expect([...toggleOne(start, 1, false)]).toEqual([]);
  expect([...start]).toEqual([1]);
});

it("counts only picked hires still in view and still selectable", () => {
  expect(pickedInView(view, new Set([1, 3, 4, 99])).map((h) => h.id)).toEqual([1, 3]);
});

it("summarises the positions of the picked hires, most first, then alphabetically", () => {
  expect(positionSummary([hire(1, "Branch Cashier"), hire(2, "Branch Cashier"), hire(3, "Production Staff")])).toBe("Branch Cashier 2 · Production Staff 1");
  expect(positionSummary([hire(1, "Cook"), hire(2, "Baker")])).toBe("Baker 1 · Cook 1");
  expect(positionSummary([])).toBe("");
});
