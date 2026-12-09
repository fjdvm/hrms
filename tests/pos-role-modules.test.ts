import { expect, it } from "vitest";
import { modulesForPosition } from "@/lib/pos-role-modules";
import type { AccountRequestOptions } from "@/lib/portal/account-requests";

const names = ["Sales Processing", "Order Management", "Product Management", "Stock Management", "Sales Report", "Location Management"];
const options: AccountRequestOptions = {
  roles: [],
  systems: [
    { id: "crm", name: "CREOMS", modules: [{ id: 90, name: "Order Management" }] },
    { id: "pos", name: "POS", modules: names.map((name, index) => ({ id: index + 1, name })) },
  ],
};
const picked = (position: string | null) => [...modulesForPosition(position, options)].sort();

it("ticks the Cashier's two POS Modules, from the POS system only", () => {
  expect(picked("Cashier")).toEqual(["1", "2"]);
});

it("ticks the POS Manager's five Modules", () => {
  expect(picked(" pos  manager ")).toEqual(["1", "2", "3", "4", "5"]);
});

it("ticks the General Manager's three Modules", () => {
  expect(picked("General Manager")).toEqual(["2", "5", "6"]);
});

it("ticks nothing for any other role", () => {
  expect(picked("HRMS Manager")).toEqual([]);
  expect(picked(null)).toEqual([]);
});

it("falls back to every system when the Portal has no POS system", () => {
  const plain: AccountRequestOptions = { roles: [], systems: [{ id: "x", name: "Shop", modules: [{ id: 7, name: "Sales Processing" }] }] };
  expect([...modulesForPosition("Cashier", plain)]).toEqual(["7"]);
});
