import { expect, it } from "vitest";
import { alreadyStarted, checkRequestForm, chosenModules, moduleKeysOfRole, toggleModule } from "@/lib/account-request-form";

const options = {
  roles: [{ id: 1, name: "Cashier", moduleIds: [10, "11"] }],
  systems: [{ id: "pos", name: "POS", modules: [{ id: 10, name: "Sales" }, { id: "11", name: "Refunds" }] }, { id: 2, name: "IMS", modules: [{ id: 20, name: "Stock" }] }],
};

it("starts the Modules from the Role's template, and from none for no Role", () => {
  expect([...moduleKeysOfRole(options.roles[0])]).toEqual(["10", "11"]);
  expect(moduleKeysOfRole(undefined).size).toBe(0);
});

it("ticks and unticks one Module without changing the set it was given", () => {
  const start = new Set(["10"]);
  expect([...toggleModule(start, "20", true)]).toEqual(["10", "20"]);
  expect([...toggleModule(start, "10", false)]).toEqual([]);
  expect([...start]).toEqual(["10"]);
});

it("sends the Portal's own ids back, number or string, in the Portal's order", () => {
  expect(chosenModules(options, new Set(["20", "11"]))).toEqual(["11", 20]);
  expect(chosenModules(options, new Set())).toEqual([]);
});

it("asks for the work email, a Role, a Module and a date, with the dialog's messages", () => {
  expect(checkRequestForm({ workEmail: " ", roleId: "", moduleKeys: new Set(), neededFrom: "" })).toEqual({
    workEmail: "Enter the work email.", roleId: "Choose a Portal Role.", moduleIds: "Choose at least one Module.", neededFrom: "Enter a valid date.",
  });
  expect(checkRequestForm({ workEmail: "a@brenraphaels.ph", roleId: "1", moduleKeys: new Set(["10"]), neededFrom: "2026-12-01" })).toEqual({});
});

it("says already started for today or earlier, never for no date", () => {
  expect(alreadyStarted("2026-12-01", "2026-12-01")).toBe(true);
  expect(alreadyStarted("2026-11-30", "2026-12-01")).toBe(true);
  expect(alreadyStarted("2026-12-02", "2026-12-01")).toBe(false);
  expect(alreadyStarted("", "2026-12-01")).toBe(false);
});
