"use client";

import { useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";

const CUSTOM = "\u0000custom";

/**
 * The place for a role that is not a POS role: a dropdown of the HRMS workplaces (Main, Production, Kitchen…) with "Custom…" last, which opens a
 * name field for a place not on the list yet. The server adds it to the list when the form is saved. A place saved earlier that is not on the list stays
 * selectable. `value` is always the place's name, whichever way it was chosen.
 */
export function SitePicker({ id, name, value, onChange, sites, placeholder = "Choose a location", disabled, selectClassName, inputClassName, describedBy, invalid, themed = false }: {
  id: string; name?: string; value: string; onChange: (value: string) => void; sites: string[]; placeholder?: string; disabled?: boolean;
  themed?: boolean; selectClassName?: string; inputClassName?: string; describedBy?: string; invalid?: boolean;
}) {
  const [custom, setCustom] = useState(false);
  const listed = sites.some((site) => site.toLowerCase() === value.trim().toLowerCase());
  const extra = value && !listed && !custom ? [value] : [];
  return (
    <div className="flex flex-col gap-[6px]">
      {themed ? (
        <Select name={custom ? undefined : name} value={custom ? CUSTOM : value} disabled={disabled} onValueChange={(next) => {
          if (next === CUSTOM) { setCustom(true); onChange(""); } else { setCustom(false); onChange(next); }
        }}>
          <SelectTrigger id={id} aria-invalid={invalid || undefined} aria-describedby={describedBy} className={selectClassName}><SelectValue placeholder={placeholder} /></SelectTrigger>
          <SelectContent>
            {[...extra, ...sites].map((site) => <SelectItem key={site} value={site}>{site}</SelectItem>)}
            <SelectItem value={CUSTOM}>Custom?</SelectItem>
          </SelectContent>
        </Select>
      ) : (
      <select id={id} name={custom ? undefined : name} value={custom ? CUSTOM : value} disabled={disabled} aria-invalid={invalid || undefined} aria-describedby={describedBy} className={selectClassName}
        onChange={(event) => {
          if (event.target.value === CUSTOM) { setCustom(true); onChange(""); } else { setCustom(false); onChange(event.target.value); }
        }}>
        <option value="" disabled>{placeholder}</option>
        {[...extra, ...sites].map((site) => <option key={site} value={site}>{site}</option>)}
        <option value={CUSTOM}>Custom…</option>
      </select>
      )}
      {custom && (
        <Input id={`${id}-custom`} name={name} value={value} disabled={disabled} maxLength={100} placeholder="Name of the new location" aria-label="New location name"
          aria-invalid={invalid || undefined} className={inputClassName} onChange={(event) => onChange(event.target.value)} />
      )}
    </div>
  );
}
