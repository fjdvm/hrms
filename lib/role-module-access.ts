import { key, moduleKeysOfRole } from "./account-request-form";
import type { PortalRole, PortalSystem } from "./portal/account-requests";

/**
 * Which Systems and Modules a Portal Role may hold on an Account request. Mirrors the Portal's
 * `lib/admin/role-system-access.ts` and `lib/admin/management-module.ts` (brenraphaels-authentication):
 * keep the two in step. Frontend only, like the Portal's Add new user screen: the server does not check it.
 * Names are the stored ones the Portal sends: "CRMS" shows as CREOMS.
 */
const ROLE_SYSTEMS: Readonly<Record<string, readonly string[]>> = {
  "CRMS Manager": ["CRMS"],
  "CREOMS Manager": ["CRMS"],
  "POS Manager": ["POS"],
  Cashier: ["POS"],
  "HRMS Manager": ["HRMS"],
  "IMS Manager": ["IMS"],
  "QA Officer": ["IMS"],
  "Head Cook": ["IMS"],
};

/** The CREOMS Module for Commerce Settings, only for Manager-level Roles and Admins. */
const MANAGEMENT_MODULE = "Management";
const MANAGEMENT_ROLES: readonly string[] = [
  "CRMS Manager", "CREOMS Manager", "Manager", "General Manager", "CEO", "VP", "Vice President", "Admin", "Super Admin",
];

/** With no Role chosen yet nothing is limited. Any Role not listed (Admin, CEO, VP, General Manager, Staff/Employee) may be given every System. */
export function isSystemAllowed(roleName: string | null | undefined, systemName: string): boolean {
  if (!roleName || !Object.hasOwn(ROLE_SYSTEMS, roleName)) return true;
  return ROLE_SYSTEMS[roleName].includes(systemName);
}

/** A Module is allowed when its System is, and CREOMS Management only for Manager-level Roles. */
export function isModuleAllowed(roleName: string | null | undefined, systemName: string, moduleName: string): boolean {
  if (!isSystemAllowed(roleName, systemName)) return false;
  if (roleName && systemName === "CRMS" && moduleName === MANAGEMENT_MODULE) return MANAGEMENT_ROLES.includes(roleName);
  return true;
}

/** The Module keys of a System this Role may hold. */
export const allowedModuleKeys = (roleName: string | null | undefined, system: PortalSystem): string[] =>
  system.modules.filter((module) => isModuleAllowed(roleName, system.name, module.name)).map((module) => key(module.id));

/** Drops every ticked Module key this Role may not hold. Keys the Portal did not list are kept. */
export function pruneToRole(roleName: string | null | undefined, systems: readonly PortalSystem[], keys: Iterable<string>): Set<string> {
  const allowed = new Set(systems.flatMap((system) => allowedModuleKeys(roleName, system)));
  const known = new Set(systems.flatMap((system) => system.modules.map((module) => key(module.id))));
  return new Set([...keys].filter((id) => allowed.has(id) || !known.has(id)));
}

/** The Modules a Role starts with: its template plus `extra` (a POS position's own set), less any it may not hold. */
export const modulesForRole = (role: PortalRole | undefined, systems: readonly PortalSystem[], extra: Iterable<string> = []): Set<string> =>
  pruneToRole(role?.name, systems, [...moduleKeysOfRole(role), ...extra]);

/** A System's stored name as the Portal shows it. */
export const systemLabel = (name: string) => name.replace(/\bCRMS\b/g, "CREOMS");
