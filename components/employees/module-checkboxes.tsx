import { Checkbox } from "@/components/ui/checkbox";
import type { PortalSystem } from "@/lib/portal/account-requests";
import { key } from "@/lib/account-request-form";
import { allowedModuleKeys, isModuleAllowed, systemLabel } from "@/lib/role-module-access";
import { LABEL, Problem, Required } from "./request-field-parts";

/**
 * The Module checkboxes: one card per System, after the Portal's Add new user matrix (Figma "modules/<System>"). A System the chosen Role
 * may not hold is dimmed and locked, and Select all covers only the Modules it may hold. `who` is the first name (or the group) the hint speaks of.
 */
export function ModuleCheckboxes({ idPrefix = "request", systems, checked, roleName, who, disabled, problem, onChange }: {
  idPrefix?: string; systems: PortalSystem[]; checked: ReadonlySet<string>; roleName?: string | null; who: string; disabled?: boolean; problem?: string;
  onChange: (next: Set<string>) => void;
}) {
  const set = (ids: string[], on: boolean) => {
    const next = new Set(checked);
    for (const id of ids) if (on) next.add(id); else next.delete(id);
    onChange(next);
  };
  return (
    <fieldset className="flex min-w-0 flex-col gap-[8px]" aria-describedby={`${idPrefix}-modules-error`} disabled={disabled}>
      <legend className={`${LABEL} mb-[2px]`}>Modules <Required /></legend>
      <p className="text-xs text-zinc-500">{roleName ? `Pre-filled from the Role. Tick or untick to give exactly the access ${who} needs.` : "Choose a Role first: it pre-fills the Modules and limits which Systems can be given."}</p>
      <div className="grid gap-[12px] md:grid-cols-2">
        {systems.filter((system) => system.modules.length > 0).map((system) => {
          const selectable = allowedModuleKeys(roleName, system);
          const locked = selectable.length === 0;
          const count = system.modules.filter((module) => checked.has(key(module.id))).length;
          const ticked = selectable.filter((id) => checked.has(id)).length;
          const full = !locked && ticked === selectable.length;
          const allId = `${idPrefix}-system-${key(system.id)}-all`;
          return (
            <div key={key(system.id)} role="group" aria-label={system.name} aria-disabled={locked || undefined}
              className={`min-w-0 overflow-hidden rounded-[10px] border border-[#e4e4e7] bg-white ${locked ? "opacity-50" : ""}`}>
              <div className="flex items-center gap-[10px] border-b border-[#ebebeb] bg-zinc-50 px-[14px] py-[10px]">
                <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-zinc-900">{systemLabel(system.name)}</span>
                <span className="whitespace-nowrap text-xs font-medium text-zinc-500">{count} of {system.modules.length}</span>
                <div className="flex items-center gap-[6px]">
                  <Checkbox id={allId} aria-label={`Select all ${systemLabel(system.name)}`} checked={full ? true : ticked > 0 ? "indeterminate" : false} disabled={locked}
                    onCheckedChange={() => set(selectable, !full)} />
                  <label htmlFor={allId} aria-hidden className="whitespace-nowrap text-[13px] font-medium text-zinc-700">Select all</label>
                </div>
              </div>
              {locked && <p className="px-[14px] pt-[10px] text-xs text-zinc-500">Not available for this role.</p>}
              <div className="grid gap-[8px] px-[14px] pb-[12px] pt-[10px] sm:grid-cols-2">
                {system.modules.map((module) => {
                  const id = `${idPrefix}-module-${key(system.id)}-${key(module.id)}`;
                  const allowed = isModuleAllowed(roleName, system.name, module.name);
                  return (
                    <div key={key(module.id)} className={`flex items-center gap-[8px] ${allowed ? "" : "opacity-60"}`}>
                      <Checkbox id={id} checked={allowed && checked.has(key(module.id))} disabled={!allowed}
                        onCheckedChange={(on) => set([key(module.id)], on === true)} />
                      <label htmlFor={id} className="text-sm text-zinc-800">{module.name}</label>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      <Problem id={`${idPrefix}-modules-error`} text={problem} />
    </fieldset>
  );
}
