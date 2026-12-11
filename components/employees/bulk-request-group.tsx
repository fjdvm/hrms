import { Mail } from "lucide-react";
import { Input } from "@/components/ui/input";
import { alreadyStarted, key } from "@/lib/account-request-form";
import { pruneToRole } from "@/lib/role-module-access";
import type { GroupDraft, GroupProblems, HireDraft, HireProblems } from "@/lib/account-request-bulk-form";
import type { PositionGroup } from "@/lib/account-request-group";
import { formatOfferDate } from "@/lib/offer-view";
import type { AccountRequestOptions } from "@/lib/portal/account-requests";
import { ModuleCheckboxes } from "./module-checkboxes";
import { FIELD, Problem } from "./request-field-parts";
import { RoleSelect } from "./role-select";

type Props = {
  group: PositionGroup; index: number; options: AccountRequestOptions; state: GroupDraft; problems: GroupProblems;
  hires: Record<number, HireDraft>; hireProblems: Record<number, HireProblems>; today: string; disabled: boolean;
  onRole: (roleId: string) => void; onModules: (keys: ReadonlySet<string>) => void; onHire: (id: number, field: keyof HireDraft, value: string) => void;
};

const BADGE = "rounded-full px-[8px] py-[2px] text-[11px] font-medium";

/** One position's Role and Modules, then each of its hires with their own work email and access date. Modules are per group, never per hire. */
export function BulkRequestGroup({ group, index, options, state, problems, hires, hireProblems, today, disabled, onRole, onModules, onHire }: Props) {
  const prefix = `bulk-${index}`;
  const first = group.hires[0].name.split(/\s+/u)[0];
  const roleName = options.roles.find((role) => key(role.id) === state.roleId)?.name;
  return (
    <section aria-label={`${group.position} group`} className="flex flex-col gap-[14px] border border-[#e6e1ee] p-[16px]">
      <div className="flex items-center gap-[8px]">
        <h3 className="text-[15px] font-semibold text-zinc-900">{group.position}</h3>
        <span className="rounded-full bg-zinc-100 px-[8px] py-[2px] text-[11px] text-zinc-600">{group.hires.length} {group.hires.length === 1 ? "hire" : "hires"}</span>
      </div>
      <div className="flex items-start gap-[12px]">
        <div className="min-w-0 flex-1"><RoleSelect idPrefix={prefix} roles={options.roles} value={state.roleId} disabled={disabled} problem={problems.roleId} onChange={onRole} /></div>
        {state.roleId && <span className={`mt-[28px] ${BADGE} ${state.matched ? "bg-[#e7f6ec] text-[#15803d]" : "bg-zinc-100 text-zinc-600"}`}>{state.matched ? "Matched from position" : "Chosen by you"}</span>}
      </div>
      {state.roleId && (
        <ModuleCheckboxes idPrefix={prefix} systems={options.systems} checked={state.moduleKeys} roleName={roleName} who={group.hires.length === 1 ? first : "this group"} disabled={disabled}
          problem={problems.moduleIds} onChange={(next) => onModules(pruneToRole(roleName, options.systems, next))} />
      )}
      <ul className="flex flex-col gap-[10px]">
        {group.hires.map((hire) => {
          const draft = hires[hire.id];
          const found = hireProblems[hire.id] ?? {};
          const started = alreadyStarted(draft.neededFrom, today);
          return (
            <li key={hire.id} className="grid items-start gap-[10px] sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_150px]">
              <div className="flex items-center gap-[10px]">
                <div aria-hidden className="flex size-[32px] shrink-0 items-center justify-center rounded-full bg-[#efe6f8] text-[11px] font-semibold text-[#5b2a86]">{hire.initials}</div>
                <div className="min-w-0"><p className="truncate text-sm font-medium text-zinc-900">{hire.name}</p><p className="text-xs text-zinc-500">{hire.employeeNumber}</p></div>
              </div>
              <div className="flex flex-col gap-[4px]">
                <div className="relative">
                  <Mail aria-hidden className="pointer-events-none absolute left-[10px] top-1/2 size-[14px] -translate-y-1/2 text-zinc-500" />
                  <Input type="email" aria-label={`Work email for ${hire.name}`} value={draft.workEmail} disabled={disabled} className={`${FIELD} pl-[32px]`}
                    aria-invalid={found.workEmail ? true : undefined} aria-describedby={`${prefix}-${hire.id}-email-error`} onChange={(e) => onHire(hire.id, "workEmail", e.target.value)} />
                </div>
                <Problem id={`${prefix}-${hire.id}-email-error`} text={found.workEmail} />
              </div>
              <div className="flex flex-col gap-[4px]">
                <Input type="date" aria-label={`Needs access from, ${hire.name}`} value={draft.neededFrom} disabled={disabled} className={FIELD}
                  aria-invalid={found.neededFrom ? true : undefined} aria-describedby={`${prefix}-${hire.id}-date-error`} onChange={(e) => onHire(hire.id, "neededFrom", e.target.value)} />
                {started && <p className="text-xs text-zinc-500">{formatOfferDate(draft.neededFrom)} · already started</p>}
                <Problem id={`${prefix}-${hire.id}-date-error`} text={found.neededFrom} />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
