import type { FieldProblems } from "@/app/(hrms)/employee-onboarding/actions";
import type { AccountRequestOptions, PortalId, PortalRole } from "./portal/account-requests";

/** The rules of the Account request form that the single dialog and the bulk dialog share. Pure, so each is tested without a screen. */
export const key = (id: PortalId) => String(id);

/** The Modules a Role starts with (its template), as the string keys the checkboxes use. */
export const moduleKeysOfRole = (role: PortalRole | undefined): Set<string> => new Set((role?.moduleIds ?? []).map(key));

/** A new set with one Module ticked or unticked. */
export function toggleModule(current: ReadonlySet<string>, id: string, on: boolean): Set<string> {
  const next = new Set(current);
  if (on) next.add(id); else next.delete(id);
  return next;
}

/** The Portal's own id values for the ticked Modules, in the Portal's order: the Portal is sent its ids back, never their string forms. */
export const chosenModules = (options: AccountRequestOptions, keys: ReadonlySet<string>): PortalId[] =>
  options.systems.flatMap((system) => system.modules).filter((module) => keys.has(key(module.id))).map((module) => module.id);

/** The required-field checks, with the messages the dialog shows. An empty result means the form can be sent. */
export function checkRequestForm({ workEmail, roleId, moduleKeys, neededFrom }: { workEmail: string; roleId: string; moduleKeys: ReadonlySet<string>; neededFrom: string }): FieldProblems {
  const found: FieldProblems = {};
  if (!workEmail.trim()) found.workEmail = "Enter the work email.";
  if (!roleId) found.roleId = "Choose a Portal Role.";
  if (moduleKeys.size === 0) found.moduleIds = "Choose at least one Module.";
  if (!neededFrom) found.neededFrom = "Enter a valid date.";
  return found;
}

/** "Already started": the access date is today or earlier in Manila time. */
export const alreadyStarted = (neededFrom: string, today: string) => neededFrom !== "" && neededFrom <= today;
