"use client";

import { useTrackedTransition } from "@/hooks/use-loading-bar";
import { useEffect, useState } from "react";
import { Eye, Loader2, Pencil, TriangleAlert, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { revealGovernmentIds, saveSection } from "@/app/(hrms)/employee-information/[id]/actions";
import { positionChoices } from "@/app/(hrms)/employee-information/role-actions";
import { barangayChoices, staffChoices } from "@/app/(hrms)/employee-information/choice-actions";
import { workplaceGroups } from "@/app/(hrms)/employee-information/workplaces/actions";
import { SCHEDULE_HELP, SECTION_FORMS, helpFor, idsToValues, sectionPayload, selectOptions, validateSection, visibleFields, type EditSection, type FormErrors, type FormValues } from "@/lib/employee-edit-form";
import { formatIdAsTyped, isIdKind } from "@/lib/government-ids";
import { ERROR_BORDER, INPUT_BOX } from "./edit-field-styles";
import { SitePicker } from "@/components/workplaces/site-picker";
import { isCashier, isPosRole } from "@/lib/pos-roles";
import { WorkSchedulePicker } from "@/components/hiring/work-schedule-picker";

const manilaToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });

function Form({ employeeId, section, initial, onDone, effectiveHint, workplaces, roles, staff }: { employeeId: number; section: EditSection; initial: FormValues; onDone: () => void; effectiveHint?: boolean; workplaces?: { pos: string[]; sites: string[] } | null; roles?: string[] | null; staff?: string[] | null }) {
  const spec = SECTION_FORMS[section];
  const [values, setValues] = useState<FormValues>({ ...initial, effectiveDate: "" });
  const [errors, setErrors] = useState<FormErrors>({});
  const [failure, setFailure] = useState<string>();
  const [pending, start] = useTrackedTransition();
  // The barangays of the chosen city, fetched when the city is set. Undefined while loading; null when they could not be loaded (the field then stays a text box).
  const [fetched, setFetched] = useState<{ province: string; city: string; list: string[] | null }>();
  const { addressProvince, addressCity } = values;
  useEffect(() => {
    if (section !== "personal" || !addressProvince || !addressCity) return;
    let current = true;
    const done = (list: string[] | null) => { if (current) setFetched({ province: addressProvince, city: addressCity, list }); };
    barangayChoices(addressProvince, addressCity).then(done, () => done(null));
    return () => { current = false; };
  }, [section, addressProvince, addressCity]);
  const barangays = !addressProvince || !addressCity ? [] : fetched?.province === addressProvince && fetched.city === addressCity ? fetched.list : undefined;
  // A new province empties the city, and a new city the barangay, whose choices belong to the old one.
  const set = (name: string, raw: string) => {
    const value = section === "governmentIds" && isIdKind(name) ? formatIdAsTyped(name, raw) : raw; // dashes appear as the digits are typed
    setValues(v => ({ ...v, [name]: value, ...(name === "addressProvince" && value !== v.addressProvince ? { addressCity: "", addressBarangay: "" } : {}), ...(name === "addressCity" && value !== v.addressCity ? { addressBarangay: "" } : {}) }));
    setErrors(e => ({ ...e, [name]: "" })); setFailure(undefined);
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const found = validateSection(section, values, manilaToday(), initial);
    setErrors(found);
    if (Object.keys(found).length) return;
    const payload = sectionPayload(section, values, initial);
    if (!Object.keys(payload).length) { onDone(); return; }
    start(async () => {
      const result = await saveSection(employeeId, section, payload, values.effectiveDate?.trim() || undefined);
      if (!result.ok) { setFailure(result.error); return; }
      toast.success(`${spec.title} updated`);
      onDone();
    });
  };

  const fieldFor = (field: (typeof spec.fields)[number]) => {
    // The Branch is a Workplace. A POS role picks a POS store or bazaar; any other role picks an HRMS site or "Custom" (the saved one stays even if it has closed or is not on the list yet).
    const f = field.name === "branch" && workplaces ? { ...field, kind: "select" as const, options: () => workplaces.pos, placeholder: "Choose a workplace" } : field;
    // The Position is a Role: a dropdown of the default roles and the published Job Postings' titles (the saved one stays).
    const g = f.name === "position" && roles ? { ...f, kind: "select" as const, options: () => roles, placeholder: "Choose a role" } : f;
    // Reports to is a Staff member: a dropdown of the Portal's Staff (the saved name stays). If the Portal could not answer it stays a text box.
    const h = g.name === "reportsTo" && staff ? { ...g, kind: "select" as const, options: () => staff, placeholder: "Choose a Staff member" } : g;
    // Barangay follows the city; if the list could not be loaded it stays a text box.
    const i = h.name === "addressBarangay" ? (barangays ? { ...h, options: () => barangays, placeholder: addressCity ? "Choose a barangay" : "Choose a city first" } : barangays === null ? { ...h, kind: "text" as const } : h) : h;
    return render(i);
  };
  const render = (f: (typeof spec.fields)[number]) => {
    const id = `edit-${section}-${f.name}`;
    const hasError = Boolean(errors[f.name]);
    const help = helpFor(f, initial);
    const flagged = !hasError && Boolean(f.flagged?.(initial, values));
    const border = hasError ? ERROR_BORDER : flagged ? "border-amber-500" : "";
    const locked = f.name === "branch" && isCashier(initial.position) && isCashier(values.position);
    const describedBy = [hasError ? `${id}-error` : "", help || locked ? `${id}-help` : ""].filter(Boolean).join(" ") || undefined;
    const common = { id, value: values[f.name] ?? "", disabled: pending || locked, "aria-invalid": hasError || undefined, "aria-describedby": describedBy };
    return (
      <div key={f.name} className={`flex flex-col gap-[6px] ${f.kind === "textarea" || help || f.wide ? "sm:col-span-2" : ""}`}>
        <label htmlFor={id} className="text-[13px] font-medium text-zinc-800">{f.label}{f.required && <span className="text-red-600"> *</span>}</label>
        {f.name === "branch" && workplaces && !isPosRole(values.position)
          ? <SitePicker id={id} value={values.branch ?? ""} onChange={value => set("branch", value)} sites={workplaces.sites} placeholder="Choose a workplace" disabled={pending || locked} invalid={hasError}
              describedBy={describedBy} selectClassName={`${INPUT_BOX.replace("appearance-none ", "")} border ${border}`} />
          : f.kind === "textarea"
          ? <Textarea {...common} onChange={e => set(f.name, e.target.value)} />
          : f.kind === "select"
              ? <select {...common} onChange={e => set(f.name, e.target.value)} className={`${INPUT_BOX.replace("appearance-none ", "")} border ${border}`}>
                  <option value="" disabled={f.required}>{f.placeholder ?? `Choose ${f.label.toLowerCase()}`}</option>
                  {selectOptions(f, values, initial).map(option => <option key={option} value={option}>{option}</option>)}
                </select>
              : <Input {...common} type={f.kind === "date" ? "date" : f.kind === "number" ? "number" : "text"}
                  inputMode={f.kind === "number" || f.name === "addressZip" || (section === "governmentIds" && isIdKind(f.name)) ? "numeric" : undefined} maxLength={f.name === "addressZip" ? 4 : undefined}
                  placeholder={f.placeholder} className={`${INPUT_BOX} ${border}`} onChange={e => set(f.name, e.target.value)} />}
        {hasError && <p id={`${id}-error`} role="alert" className="text-xs text-destructive">{errors[f.name]}</p>}
        {locked ? <p id={`${id}-help`} className="text-xs text-zinc-500">Set by the POS. A Cashier&apos;s branch follows their POS assignment, so it can&apos;t be changed here.</p>
          : help && <p id={`${id}-help`} className="text-xs text-zinc-500">{help}</p>}
      </div>
    );
  };

  return (
    <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
      <div className="grid min-h-0 flex-1 gap-[14px] overflow-y-auto px-[24px] py-[20px] sm:grid-cols-2">
        {visibleFields(section, initial).map(fieldFor)}
        {section === "employment" && (
          <div role="group" aria-labelledby="edit-employment-schedule" className="flex flex-col gap-[6px] sm:col-span-2">
            <span id="edit-employment-schedule" className="text-[13px] font-medium text-zinc-800">Work schedule</span>
            <WorkSchedulePicker appearance="dialog" idPrefix="edit-employment" hints={SCHEDULE_HELP}
              value={{ workDays: values.workingDays ?? "", shiftStart: values.shiftStart ?? "", shiftEnd: values.shiftEnd ?? "" }}
              errors={{ workDays: errors.workingDays, shiftStart: errors.shiftStart, shiftEnd: errors.shiftEnd }}
              onChange={(next) => { set("workingDays", next.workDays); set("shiftStart", next.shiftStart); set("shiftEnd", next.shiftEnd); }} />
          </div>
        )}
        {spec.effectiveDate && (
          <div className="flex flex-col gap-[6px] sm:col-span-2">
            <label htmlFor={`edit-${section}-effective`} className="text-[13px] font-medium text-zinc-800">Effective date</label>
            <Input id={`edit-${section}-effective`} type="date" value={values.effectiveDate} disabled={pending} className={INPUT_BOX} onChange={e => set("effectiveDate", e.target.value)} />
            {errors.effectiveDate ? <p role="alert" className="text-xs text-destructive">{errors.effectiveDate}</p>
              : <p className="text-xs text-zinc-500">{effectiveHint ?? "When a change to position, department, branch, employment type, reports to, status or pay takes effect. Defaults to today."}</p>}
          </div>
        )}
        {spec.notice && (spec.noticeWhen?.(values) ?? true) && (
          <div role="note" className="flex items-start gap-[8px] rounded-lg bg-[#fdf1d8] px-[12px] py-[10px] sm:col-span-2">
            <TriangleAlert aria-hidden className="mt-[2px] size-[16px] shrink-0 text-[#8a5a00]" />
            <p className="text-[13px] leading-[19px] text-[#8a5a00]">{spec.notice}</p>
          </div>
        )}
        {failure && <p role="alert" className="text-sm text-destructive sm:col-span-2">{failure}</p>}
      </div>
      <div className="flex shrink-0 items-center justify-end gap-sm border-t border-[#ebebeb] bg-zinc-50 px-[24px] py-[14px]">
        {spec.footnote && <p className="mr-auto text-xs text-zinc-500">{spec.footnote}</p>}
        <DialogClose asChild><Button type="button" variant="outline" disabled={pending} className="h-auto rounded-lg border-zinc-200 px-[16px] py-[9px] shadow-none">Cancel</Button></DialogClose>
        <Button type="submit" disabled={pending} className="h-auto rounded-lg bg-[#5b2a86] px-[16px] py-[9px]">{pending && <Loader2 className="animate-spin" />}Save changes</Button>
      </div>
    </form>
  );
}

/** A section's own Edit button and dialog. Government IDs ask the server for the real values when the dialog opens. */
export function EditSectionButton({ employeeId, section, initial, label = "Edit", primary, subject, className }: { employeeId: number; section: EditSection; initial: FormValues; label?: string; primary?: boolean; subject?: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState<FormValues>();
  const [loadError, setLoadError] = useState<string>();
  const [workplaces, setWorkplaces] = useState<{ pos: string[]; sites: string[] } | null>();
  const [roles, setRoles] = useState<string[] | null>();
  const [staff, setStaff] = useState<string[] | null>();
  const needsReveal = section === "governmentIds";

  const change = async (next: boolean) => {
    setOpen(next);
    if (!next) { setLoaded(undefined); setLoadError(undefined); setWorkplaces(undefined); setRoles(undefined); setStaff(undefined); return; }
    if (section === "employment") {
      workplaceGroups().then(setWorkplaces, () => setWorkplaces(null));
      positionChoices().then(setRoles, () => setRoles(null));
      staffChoices().then(setStaff, () => setStaff(null));
    }
    if (!needsReveal) return;
    const result = await revealGovernmentIds(employeeId);
    if (result.ok) setLoaded(idsToValues(result.values ?? {})); else setLoadError(result.error);
  };
  const ready = !needsReveal || loaded;

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogTrigger asChild>
        {primary
          ? <Button className={`h-auto rounded-lg bg-[#5b2a86] px-[14px] py-[9px] ${className ?? ""}`}><Pencil /> {label}</Button>
          : <Button variant="outline" aria-label={`Edit ${SECTION_FORMS[section].title}`} className="h-auto gap-[6px] rounded-lg border-[#e6e1ee] px-[12px] py-[6px] text-[13px] shadow-none"><Pencil className="size-[14px]" />{label}</Button>}
      </DialogTrigger>
      <DialogContent showClose={false} overlayClassName="bg-[rgba(18,13,26,0.45)]"
        className="flex w-[calc(100vw-32px)] max-w-[580px] flex-col gap-0! overflow-hidden rounded-2xl border-0 p-0! shadow-[0_20px_24px_rgba(0,0,0,0.2)] sm:max-w-[580px] sm:rounded-2xl sm:p-0! md:max-w-[580px] lg:max-w-[580px] max-sm:bottom-0 max-sm:left-0 max-sm:top-auto max-sm:max-h-[92dvh] max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none max-sm:rounded-t-2xl">
        {/* Phone: a bottom sheet. The header and the footer stay put and only the fields scroll. From `sm` up it is the centred dialog it was. */}
        <div className="flex shrink-0 items-start justify-between gap-[12px] border-b border-[#ebebeb] pb-[16px] pl-[24px] pr-[18px] pt-[20px]">
          <div className="flex min-w-0 flex-col gap-[3px]">
            <DialogTitle className="text-[17px] font-semibold leading-[normal] tracking-normal text-foreground">Edit {SECTION_FORMS[section].title.toLowerCase()}</DialogTitle>
            <DialogDescription className="text-[13px] leading-[normal] text-zinc-500">
              {needsReveal ? "Opening this shows the full numbers and is recorded in the activity log." : section === "employment" && subject ? subject : "Changes are recorded in the activity log."}
            </DialogDescription>
          </div>
          <DialogClose asChild>
            <button type="button" aria-label="Close" className="-mr-[4px] -mt-[2px] shrink-0 rounded-md p-[6px] text-zinc-500 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><X aria-hidden className="size-[18px]" /></button>
          </DialogClose>
        </div>
        {ready ? <Form key={`${workplaces ? "w" : "p"}${roles ? "r" : "p"}${staff ? "s" : "p"}`} employeeId={employeeId} section={section} initial={loaded ?? initial} workplaces={workplaces} roles={roles} staff={staff} onDone={() => change(false)} />
          : <p role={loadError ? "alert" : "status"} className={`px-[24px] py-[28px] text-sm ${loadError ? "text-destructive" : "text-zinc-500"}`}>{loadError ?? "Loading…"}</p>}
      </DialogContent>
    </Dialog>
  );
}

/** Reveals one masked government ID: the real value is requested from the server on click, and lives only in this component. */
export function RevealableId({ employeeId, field, masked }: { employeeId: number; field: "sss" | "philhealth" | "pagibigMid" | "tin"; masked: string }) {
  const [value, setValue] = useState<string>();
  const [error, setError] = useState<string>();
  const [pending, start] = useTrackedTransition();
  const label = { sss: "SSS number", philhealth: "PhilHealth number", pagibigMid: "Pag-IBIG MID", tin: "TIN" }[field];
  const toggle = () => {
    if (value) { setValue(undefined); return; }
    start(async () => {
      const result = await revealGovernmentIds(employeeId, [field]);
      if (result.ok) setValue(result.values?.[field] ?? masked); else setError(result.error);
    });
  };
  return (
    <span className="flex items-center gap-[6px]">
      <span>{value ?? masked}</span>
      <button type="button" onClick={toggle} disabled={pending} aria-label={value ? `Hide ${label}` : `Reveal ${label}`}
        className="rounded-md p-1 text-zinc-500 hover:text-zinc-900 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50">
        {pending ? <Loader2 className="size-[14px] animate-spin" /> : <Eye className="size-[14px]" />}
      </button>
      {error && <span role="alert" className="text-xs text-destructive">{error}</span>}
    </span>
  );
}
