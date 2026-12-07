import type { PortalRole } from "@/lib/portal/account-requests";
import { key } from "@/lib/account-request-form";
import { LABEL, Problem, Required } from "./request-field-parts";

/** The Portal Role picker. `idPrefix` keeps ids unique when several are on one screen; the single dialog uses "request". */
export function RoleSelect({ idPrefix = "request", roles, value, disabled, problem, onChange }: { idPrefix?: string; roles: PortalRole[]; value: string; disabled?: boolean; problem?: string; onChange: (id: string) => void }) {
  return (
    <div className="flex flex-col gap-[6px]">
      <label htmlFor={`${idPrefix}-role`} className={LABEL}>Role <Required /></label>
      <select id={`${idPrefix}-role`} value={value} disabled={disabled} onChange={e => onChange(e.target.value)}
        aria-invalid={problem ? true : undefined} aria-describedby={`${idPrefix}-role-error`}
        className="h-auto rounded-lg border border-[#e4e4e7] bg-white px-[12px] py-[9px] text-sm focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-50">
        <option value="" disabled>Choose a Role</option>
        {roles.map(role => <option key={key(role.id)} value={key(role.id)}>{role.name}</option>)}
      </select>
      <Problem id={`${idPrefix}-role-error`} text={problem} />
    </div>
  );
}
