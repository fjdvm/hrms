import { describe, expect, it } from "vitest";
import { isModuleAllowed, isSystemAllowed, modulesForRole, pruneToRole, systemLabel } from "@/lib/role-module-access";

const SYSTEMS = ["CRMS", "HRMS", "IMS", "POS"];

describe("Role-limited System access (mirrors the Portal)", () => {
  it.each([
    ["CRMS Manager", "CRMS"],
    ["POS Manager", "POS"],
    ["HRMS Manager", "HRMS"],
    ["IMS Manager", "IMS"],
    ["Cashier", "POS"],
    ["QA Officer", "IMS"],
    ["Head Cook", "IMS"],
  ])("%s may only be given %s", (role, only) => {
    for (const system of SYSTEMS) expect(isSystemAllowed(role, system)).toBe(system === only);
  });

  it.each(["Admin", "CEO", "VP", "General Manager", "Staff/Employee"])("%s may be given every System", (role) => {
    for (const system of SYSTEMS) expect(isSystemAllowed(role, system)).toBe(true);
  });

  it("limits nothing before a Role is chosen", () => {
    for (const system of SYSTEMS) expect(isSystemAllowed(null, system)).toBe(true);
    expect(isModuleAllowed(undefined, "CRMS", "Management")).toBe(true);
  });

  it("keeps CREOMS Management from Staff/Employee but not from a CREOMS Manager", () => {
    expect(isModuleAllowed("Staff/Employee", "CRMS", "Management")).toBe(false);
    expect(isModuleAllowed("Staff/Employee", "CRMS", "Orders")).toBe(true);
    expect(isModuleAllowed("CRMS Manager", "CRMS", "Management")).toBe(true);
    expect(isModuleAllowed("Admin", "CRMS", "Management")).toBe(true);
  });

  const systems = [
    { id: "s-crms", name: "CRMS", modules: [{ id: "c-orders", name: "Orders" }, { id: "c-mgmt", name: "Management" }] },
    { id: "s-pos", name: "POS", modules: [{ id: 7, name: "Sales Processing" }] },
  ];

  it("drops the Modules a Role may not hold, and keeps keys the Portal did not list", () => {
    expect([...pruneToRole("Cashier", systems, ["c-orders", "7"])]).toEqual(["7"]);
    expect([...pruneToRole("Staff/Employee", systems, ["c-orders", "c-mgmt", "7", "gone"])]).toEqual(["c-orders", "7", "gone"]);
    expect([...pruneToRole("General Manager", systems, ["c-orders", "c-mgmt", "7"])]).toEqual(["c-orders", "c-mgmt", "7"]);
  });

  it("starts a Role's Modules from its template plus extras, less any it may not hold", () => {
    const cashier = { id: 1, name: "Cashier", moduleIds: ["c-orders", 7] };
    expect([...modulesForRole(cashier, systems, ["c-mgmt"])]).toEqual(["7"]);
    expect(modulesForRole(undefined, systems).size).toBe(0);
  });

  it("shows CRMS as CREOMS", () => {
    expect(systemLabel("CRMS")).toBe("CREOMS");
    expect(systemLabel("POS")).toBe("POS");
  });
});
