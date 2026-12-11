"use client";

import { useTrackedTransition } from "@/hooks/use-loading-bar";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Mail, Send, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { loadAccountRequestOptions, sendAccountRequest, type FieldProblems } from "@/app/(hrms)/employee-onboarding/actions";
import type { OnboardingRow } from "@/lib/employees";
import type { AccountRequestOptions } from "@/lib/portal/account-requests";
import { formatOfferDate } from "@/lib/offer-view";
import { alreadyStarted, checkRequestForm, chosenModules, key } from "@/lib/account-request-form";
import { modulesForRole, pruneToRole } from "@/lib/role-module-access";
import { FIELD, LABEL, Problem, Required } from "./request-field-parts";
import { modulesForPosition } from "@/lib/pos-role-modules";
import { ModuleCheckboxes } from "./module-checkboxes";
import { RoleSelect } from "./role-select";

const manilaToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });

type Employee = Pick<OnboardingRow, "id" | "name" | "initials" | "employeeNumber" | "position" | "branch" | "startDate" | "workEmail">;

function Form({ employee, options, onDone }: { employee: Employee; options: AccountRequestOptions; onDone: () => void }) {
  const router = useRouter();
  const [workEmail, setWorkEmail] = useState(employee.workEmail);
  const [roleId, setRoleId] = useState("");
  const [moduleIds, setModuleIds] = useState<Set<string>>(() => modulesForPosition(employee.position, options));
  const [neededFrom, setNeededFrom] = useState(employee.startDate);
  const [note, setNote] = useState("");
  const [problems, setProblems] = useState<FieldProblems>({});
  const [failure, setFailure] = useState<string>();
  const [pending, start] = useTrackedTransition();
  const clear = (field: keyof FieldProblems) => { setProblems(p => ({ ...p, [field]: undefined })); setFailure(undefined); };
  const firstName = employee.name.split(/\s+/u)[0];
  const started = alreadyStarted(neededFrom, manilaToday());

  const chooseRole = (id: string) => {
    setRoleId(id);
    const role = options.roles.find(r => key(r.id) === id);
    // A POS role keeps its own Modules (Cashier, POS Manager, General Manager) beside the chosen Portal Role's template, less any the Role may not hold.
    setModuleIds(modulesForRole(role, options.systems, modulesForPosition(employee.position, options)));
    clear("roleId"); clear("moduleIds");
  };
  const roleName = options.roles.find(r => key(r.id) === roleId)?.name;
  const changeModules = (next: Set<string>) => {
    setModuleIds(pruneToRole(roleName, options.systems, next));
    clear("moduleIds");
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const found = checkRequestForm({ workEmail, roleId, moduleKeys: pruneToRole(roleName, options.systems, moduleIds), neededFrom });
    setProblems(found);
    if (Object.keys(found).length) return;
    const role = options.roles.find(r => key(r.id) === roleId)!;
    // Send the Portal's own id values back, not their string forms.
    const chosen = chosenModules(options, pruneToRole(role.name, options.systems, moduleIds));
    start(async () => {
      const result = await sendAccountRequest(employee.id, { workEmail: workEmail.trim(), roleId: role.id, moduleIds: chosen, neededFrom, note: note.trim() || undefined });
      if (!result.ok) { setProblems(result.problems); setFailure(result.error); return; }
      toast.success(`Account request for ${employee.name} sent to the admin portal`);
      onDone();
      router.refresh();
    });
  };

  return (
    <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 flex-col gap-[16px] overflow-y-auto overscroll-contain px-[24px] py-[20px]">
        <div className="flex items-center gap-[12px] rounded-[10px] bg-[#f7f5fa] py-[12px] pl-[12px] pr-[14px]">
          <div aria-hidden className="flex size-[40px] shrink-0 items-center justify-center rounded-full bg-[#efe6f8] text-[11px] font-semibold text-[#5b2a86]">{employee.initials}</div>
          <div className="flex min-w-0 flex-col gap-[2px]">
            <p className="text-[15px] font-semibold text-[#18181b]">{employee.name}</p>
            <p className="text-xs text-zinc-500">{employee.employeeNumber} · {employee.position} · {employee.branch} · starts {formatOfferDate(employee.startDate)}</p>
          </div>
        </div>

        <RoleSelect roles={options.roles} value={roleId} disabled={pending} problem={problems.roleId} onChange={chooseRole} />

        <ModuleCheckboxes systems={options.systems} checked={moduleIds} roleName={roleName} who={firstName} disabled={pending} problem={problems.moduleIds} onChange={changeModules} />

        <div className="grid items-start gap-[16px] sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <div className="flex flex-col gap-[6px]">
            <label htmlFor="request-work-email" className={LABEL}>Work email (login) <Required /></label>
            <div className="relative">
              <Mail aria-hidden className="pointer-events-none absolute left-[12px] top-1/2 size-[16px] -translate-y-1/2 text-zinc-500" />
              <Input id="request-work-email" type="email" value={workEmail} disabled={pending} className={`${FIELD} pl-[36px]`}
                aria-invalid={problems.workEmail ? true : undefined} aria-describedby="request-work-email-hint request-work-email-error"
                onChange={e => { setWorkEmail(e.target.value); clear("workEmail"); }} />
            </div>
            <Problem id="request-work-email-error" text={problems.workEmail} />
            <p id="request-work-email-hint" className="text-xs text-zinc-500">The login details will be sent here and to {firstName}’s personal email.</p>
          </div>
          <div className="flex flex-col gap-[6px]">
            <label htmlFor="request-needed-from" className={LABEL}>Needs access from <Required /></label>
            <Input id="request-needed-from" type="date" value={neededFrom} disabled={pending} className={FIELD}
              aria-invalid={problems.neededFrom ? true : undefined} aria-describedby="request-needed-from-error"
              onChange={e => { setNeededFrom(e.target.value); clear("neededFrom"); }} />
            {started && <p className="text-xs text-zinc-500">{formatOfferDate(neededFrom)} · already started</p>}
            <Problem id="request-needed-from-error" text={problems.neededFrom} />
          </div>
        </div>

        <div className="flex flex-col gap-[6px]">
          <label htmlFor="request-note" className={LABEL}>Note to admin <span className="font-normal text-zinc-400">(optional)</span></label>
          <Textarea id="request-note" value={note} disabled={pending} rows={2} className={FIELD}
            aria-invalid={problems.note ? true : undefined} aria-describedby="request-note-error"
            onChange={e => { setNote(e.target.value); clear("note"); }} />
          <Problem id="request-note-error" text={problems.note} />
        </div>

        <div className="rounded-lg bg-[#eef4fd] px-[12px] py-[10px] text-[13px] text-[#1d4f91]">You’ll be notified when the admin creates the account. {firstName} gets their login by email.</div>
        {failure && <p role="alert" className="text-sm text-destructive">{failure}</p>}
      </div>
      <div className="flex shrink-0 items-center justify-end gap-[8px] border-t border-[#ebebeb] bg-zinc-50 px-[24px] py-[14px]">
        <DialogClose asChild><Button type="button" variant="outline" disabled={pending} className="h-auto rounded-lg border-[#e6e1ee] px-[14px] py-[9px] shadow-none">Cancel</Button></DialogClose>
        <Button type="submit" disabled={pending} className="h-auto rounded-lg bg-[#5b2a86] px-[14px] py-[9px]">
          {pending ? <Loader2 className="animate-spin" /> : <Send />}Send to admin portal
        </Button>
      </div>
    </form>
  );
}

/** "Request user account" on a Not requested row. The Portal's Roles and Modules are fetched when the dialog opens. */
export function RequestAccountDialog({ employee }: { employee: Employee }) {
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<AccountRequestOptions>();
  const [loadError, setLoadError] = useState<string>();

  const change = async (next: boolean) => {
    setOpen(next);
    if (!next) { setOptions(undefined); setLoadError(undefined); return; }
    const result = await loadAccountRequestOptions();
    if (result.ok) setOptions(result.options); else setLoadError(result.error);
  };

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogTrigger asChild>
        <Button type="button" size="sm" className="h-auto rounded-lg px-[12px] py-[6px] text-[13px]"><UserPlus aria-hidden />Request user account</Button>
      </DialogTrigger>
      <DialogContent showClose={false} overlayClassName="bg-[rgba(18,13,26,0.45)]"
        className="flex max-h-[90vh] w-[calc(100vw-32px)] max-w-[680px] flex-col gap-0 overflow-hidden rounded-2xl border-0 p-0 shadow-[0_20px_24px_rgba(0,0,0,0.2)] sm:max-w-[680px] sm:rounded-2xl sm:p-0 md:max-w-[680px] lg:max-w-[680px]">
        <div className="flex shrink-0 flex-col gap-[3px] border-b border-[#ebebeb] pb-[16px] pl-[24px] pr-[18px] pt-[20px]">
          <DialogTitle className="text-[17px] font-semibold leading-[normal] tracking-normal text-foreground">Request user account</DialogTitle>
          <DialogDescription className="text-[13px] leading-[normal] text-zinc-500">Sent to the admin portal. The admin creates the login.</DialogDescription>
        </div>
        {options ? <Form employee={employee} options={options} onDone={() => change(false)} />
          : <p role={loadError ? "alert" : "status"} className={`px-[24px] py-[28px] text-sm ${loadError ? "text-destructive" : "text-zinc-500"}`}>{loadError ?? "Loading…"}</p>}
      </DialogContent>
    </Dialog>
  );
}
