import type { BulkInput } from "./account-request-bulk";
import { matchRole, type BulkHire, type PositionGroup } from "./account-request-group";
import { checkRequestForm, chosenModules, key } from "./account-request-form";
import { modulesForRole } from "./role-module-access";
import type { AccountRequestOptions } from "./portal/account-requests";

/** The bulk dialog's form state and rules. Pure, so each is tested without a screen. Role and Modules belong to a position group, never to a hire. */
export type GroupDraft = { roleId: string; matched: boolean; moduleKeys: ReadonlySet<string> };
export type HireDraft = { workEmail: string; neededFrom: string };
export type BulkDraft = { groups: Record<string, GroupDraft>; hires: Record<number, HireDraft>; note: string };

export type GroupProblems = { roleId?: string; moduleIds?: string };
export type HireProblems = { workEmail?: string; neededFrom?: string };

/** A group with its Role chosen from the position when it matches exactly, and that Role's template Modules ticked. */
const draftGroup = (position: string, options: AccountRequestOptions): GroupDraft => {
  const role = matchRole(position, options.roles);
  return { roleId: role ? key(role.id) : "", matched: Boolean(role), moduleKeys: modulesForRole(role, options.systems) };
};

/** Adds what is missing for these groups and hires, and keeps what the Staff member already typed (a retry reopens with the same entries). */
export function startDraft(previous: BulkDraft | undefined, groups: PositionGroup[], options: AccountRequestOptions): BulkDraft {
  const draft: BulkDraft = { groups: { ...previous?.groups }, hires: { ...previous?.hires }, note: previous?.note ?? "" };
  for (const group of groups) {
    draft.groups[group.key] ??= draftGroup(group.position, options);
    for (const hire of group.hires) draft.hires[hire.id] ??= { workEmail: hire.workEmail, neededFrom: hire.startDate };
  }
  return draft;
}

/** Choosing another Role replaces the group's Modules with that Role's template, less any it may not hold. */
export function chooseGroupRole(draft: BulkDraft, groupKey: string, roleId: string, options: AccountRequestOptions): BulkDraft {
  const role = options.roles.find((r) => key(r.id) === roleId);
  return { ...draft, groups: { ...draft.groups, [groupKey]: { roleId, matched: false, moduleKeys: modulesForRole(role, options.systems) } } };
}

export const setGroupModules = (draft: BulkDraft, groupKey: string, moduleKeys: ReadonlySet<string>): BulkDraft =>
  ({ ...draft, groups: { ...draft.groups, [groupKey]: { ...draft.groups[groupKey], moduleKeys } } });

export const setHireField = (draft: BulkDraft, id: number, field: keyof HireDraft, value: string): BulkDraft =>
  ({ ...draft, hires: { ...draft.hires, [id]: { ...draft.hires[id], [field]: value } } });

/** A group is ready to send once it has a Role and at least one Module. Nothing in an unready group is sent. */
export const groupProblems = (draft: GroupDraft | undefined): GroupProblems => {
  const found: GroupProblems = {};
  if (!draft?.roleId) found.roleId = "Choose a Portal Role. Nothing in this group is sent until you do.";
  else if (!draft.moduleKeys.size) found.moduleIds = "Choose at least one Module.";
  return found;
};
export const isGroupReady = (draft: GroupDraft | undefined) => Object.keys(groupProblems(draft)).length === 0;

/** Email and date problems of one hire, with the same messages as the single dialog. */
export function hireProblems(draft: HireDraft | undefined): HireProblems {
  const { workEmail, neededFrom } = checkRequestForm({ workEmail: draft?.workEmail ?? "", roleId: "x", moduleKeys: new Set(["x"]), neededFrom: draft?.neededFrom ?? "" });
  return { ...(workEmail ? { workEmail } : {}), ...(neededFrom ? { neededFrom } : {}) };
}

/** How many requests a send would make: the hires in groups that are ready. */
export const sendableCount = (groups: PositionGroup[], draft: BulkDraft) => groups.filter((g) => isGroupReady(draft.groups[g.key])).reduce((n, g) => n + g.hires.length, 0);

/** The groups that would be sent and their problems, for the dialog to show; `ok` when every ready group's hires are valid and at least one group is ready. */
export function checkBulkDraft(groups: PositionGroup[], draft: BulkDraft) {
  const ready = groups.filter((g) => isGroupReady(draft.groups[g.key]));
  const hires: Record<number, HireProblems> = {};
  for (const group of ready) for (const hire of group.hires) { const found = hireProblems(draft.hires[hire.id]); if (Object.keys(found).length) hires[hire.id] = found; }
  return { ready, hires, ok: ready.length > 0 && Object.keys(hires).length === 0 };
}

/** What the server action takes: Portal id values (never their string forms), only the ready groups, and the one optional note. */
export function toBulkInput(groups: PositionGroup[], draft: BulkDraft, options: AccountRequestOptions): BulkInput {
  const ready = groups.filter((g) => isGroupReady(draft.groups[g.key]));
  const note = draft.note.trim();
  return {
    groups: ready.map((group) => {
      const state = draft.groups[group.key];
      const role = options.roles.find((r) => key(r.id) === state.roleId)!;
      return {
        roleId: role.id, moduleIds: chosenModules(options, state.moduleKeys),
        hires: group.hires.map((hire) => ({ employeeId: hire.id, workEmail: draft.hires[hire.id].workEmail.trim(), neededFrom: draft.hires[hire.id].neededFrom })),
      };
    }),
    ...(note ? { note } : {}),
  };
}

/** The picked hires left after a send: the sent ones leave the selection, the Not sent ones stay so they can be fixed and retried. */
export const withoutSent = (picked: ReadonlySet<number>, sentIds: number[]) => new Set([...picked].filter((id) => !sentIds.includes(id)));

export type { BulkHire };
