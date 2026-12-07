"use client";

import { useState } from "react";
import { useTrackedTransition } from "@/hooks/use-loading-bar";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select";
import { buildRoleList } from "@/lib/job-roles";
import type { AddRoleResult } from "@/lib/job-roles-store";
import { matchKey } from "@/lib/validators/text";

const ADD = "\u0000add-role";

/**
 * The Job title as a dropdown of known roles, with "Add a new role…" at the bottom. The chosen title is sent as `title`.
 * A title already on the posting stays selectable even when it is not in the list (it may be an old or excluded one).
 */
export function RoleSelect({
  roles,
  value,
  onChange,
  onAdd,
  invalidProps,
}: {
  roles: string[];
  value: string;
  onChange: (title: string) => void;
  onAdd: (name: string) => Promise<AddRoleResult>;
  invalidProps?: Record<string, unknown>;
}) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string>();
  const [pending, start] = useTrackedTransition();
  const options = buildRoleList(roles);
  const listed = options.some((role) => matchKey(role) === matchKey(value));
  const shown = value && !listed ? [value, ...options] : options;
  // The selected value must be one of the options' exact spellings.
  const selected = shown.find((role) => matchKey(role) === matchKey(value)) ?? "";

  const submit = () =>
    start(async () => {
      const result = await onAdd(draft);
      if (!result.ok) return setError(result.error);
      setError(undefined);
      setAdding(false);
      setDraft("");
      onChange(result.role);
    });

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-[6px]">
      <input type="hidden" name="title" value={value} />
      <Select
        value={selected}
        onValueChange={(next) => {
          if (next === ADD) return setAdding(true);
          setAdding(false);
          onChange(next);
        }}
      >
        <SelectTrigger id="title" aria-label="Job title" {...invalidProps} className="h-auto min-w-0 flex-1 rounded-none border-0 bg-transparent px-[12px] py-[10px] text-sm shadow-none focus:ring-0">
          <SelectValue placeholder="Select a role" />
        </SelectTrigger>
        <SelectContent>
          {shown.map((role) => (
            <SelectItem key={role} value={role}>{role}</SelectItem>
          ))}
          <SelectSeparator />
          <SelectItem value={ADD}>
            <span className="flex items-center gap-xs text-primary"><Plus className="size-4" /> Add a new role…</span>
          </SelectItem>
        </SelectContent>
      </Select>
      {adding && (
        <div className="flex flex-col gap-xs border-t border-[#e4e4e7] p-[12px]">
          <div className="flex gap-sm">
            <input
              aria-label="New role"
              value={draft}
              onChange={(event) => { setDraft(event.target.value); setError(undefined); }}
              onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); submit(); } }}
              placeholder="e.g. Production Supervisor"
              aria-invalid={error ? true : undefined}
              className="min-w-0 flex-1 border border-[#e4e4e7] bg-white px-[12px] py-[8px] text-sm outline-none focus:border-[#8b5cf6] aria-[invalid=true]:border-destructive"
            />
            <Button type="button" size="sm" disabled={pending} onClick={submit}>Add role</Button>
            <Button type="button" size="sm" variant="outline" onClick={() => { setAdding(false); setError(undefined); setDraft(""); }}>Cancel</Button>
          </div>
          {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        </div>
      )}
    </div>
  );
}
