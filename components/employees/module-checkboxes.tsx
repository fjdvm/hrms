import { Checkbox } from "@/components/ui/checkbox";
import type { PortalSystem } from "@/lib/portal/account-requests";
import { key } from "@/lib/account-request-form";
import { LABEL, Problem, Required } from "./request-field-parts";

/** The Module checkboxes, grouped by system. `who` is the first name (or the group) the sentence under the heading speaks of. */
export function ModuleCheckboxes({ idPrefix = "request", systems, checked, who, disabled, problem, onToggle }: { idPrefix?: string; systems: PortalSystem[]; checked: ReadonlySet<string>; who: string; disabled?: boolean; problem?: string; onToggle: (id: string, on: boolean) => void }) {
  return (
    <fieldset className="flex flex-col gap-[8px]" aria-describedby={`${idPrefix}-modules-error`} disabled={disabled}>
      <legend className={LABEL}>Modules <Required /></legend>
      <p className="text-xs text-zinc-500">Pre-filled from the Role. Tick or untick to give exactly the access {who} needs.</p>
      <div className="flex flex-col gap-[12px] rounded-[10px] border border-[#e4e4e7] p-[12px]">
        {systems.map(system => (
          <div key={key(system.id)} role="group" aria-label={system.name} className="flex flex-col gap-[6px]">
            <p className="text-[12px] font-semibold uppercase tracking-wide text-zinc-500">{system.name}</p>
            <div className="grid gap-[6px] sm:grid-cols-2">
              {system.modules.map(module => {
                const id = `${idPrefix}-module-${key(system.id)}-${key(module.id)}`;
                return (
                  <div key={key(module.id)} className="flex items-center gap-[8px]">
                    <Checkbox id={id} checked={checked.has(key(module.id))} onCheckedChange={on => onToggle(key(module.id), on === true)} />
                    <label htmlFor={id} className="text-sm text-zinc-800">{module.name}</label>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <Problem id={`${idPrefix}-modules-error`} text={problem} />
    </fieldset>
  );
}
