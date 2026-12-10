"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, Search } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { FILTER_FIELD } from "@/components/hiring/parts";
import { cn } from "@/lib/utils";

type Employee = { id: number; name: string; employeeNumber: string };

/** Name or employee number, case ignored. */
export const matchesEmployee = (employee: Employee, query: string) => {
  const q = query.trim().toLowerCase();
  return q === "" || employee.name.toLowerCase().includes(q) || employee.employeeNumber.toLowerCase().includes(q);
};

/**
 * Chooses whose history to show: a Portal-styled field opening a searchable list, like the other filter dropdowns.
 * Choosing is a navigation, so the page stays a server page and nothing polls.
 */
export function EmployeePicker({ employees, selected }: { employees: Employee[]; selected: number | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const current = employees.find((employee) => employee.id === selected);
  const shown = useMemo(() => employees.filter((employee) => matchesEmployee(employee, query)), [employees, query]);

  const change = (next: boolean) => { setOpen(next); if (!next) setQuery(""); };
  const choose = (id: number | null) => {
    change(false);
    router.push(id === null ? "/training/history" : `/training/history?employee=${id}`);
  };
  /** Arrow keys walk the options; from the search box, Down goes to the first one. */
  const move = (event: React.KeyboardEvent, from: number) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const options = Array.from(list.current?.querySelectorAll<HTMLButtonElement>("[role=option]") ?? []);
    const next = event.key === "ArrowDown" ? Math.min(from + 1, options.length - 1) : from - 1;
    if (next < 0) list.current?.parentElement?.querySelector<HTMLInputElement>("input")?.focus();
    else options[next]?.focus();
  };

  return (
    <Popover open={open} onOpenChange={change}>
      <PopoverTrigger
        aria-label="Employee"
        className={cn(FILTER_FIELD, "w-full outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto sm:min-w-[260px] sm:max-w-[360px] data-[state=open]:ring-2 data-[state=open]:ring-ring")}
      >
        <span className="text-muted-foreground">Employee:</span>
        <span className={cn("truncate", current ? "font-medium text-foreground" : "text-muted-foreground/80")}>{current ? current.name : "Choose an employee"}</span>
        <ChevronDown className="ml-auto size-4 shrink-0 text-muted-foreground" aria-hidden />
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="flex w-[min(360px,calc(100vw-2rem))] flex-col gap-[6px] rounded-lg border-[#e4e4e7] p-[6px] shadow-[0_1px_1.5px_rgba(0,0,0,0.06),0_8px_12px_rgba(0,0,0,0.1)]"
      >
        <div className="relative">
          <Search className="pointer-events-none absolute left-[10px] top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            autoFocus
            type="search"
            aria-label="Search employees"
            placeholder="Search name or employee number"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && shown.length === 1) { event.preventDefault(); choose(shown[0].id); return; }
              move(event, -1);
            }}
            className="w-full rounded-md border border-input bg-card py-[8px] pl-[32px] pr-[10px] text-sm outline-none placeholder:text-muted-foreground/70 focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
        <div ref={list} role="listbox" aria-label="Employees" className="flex max-h-[min(320px,50vh)] flex-col gap-[2px] overflow-y-auto">
          {query.trim() === "" && <Option label="Choose an employee" muted selected={selected === null} onChoose={() => choose(null)} onKeyDown={(event) => move(event, 0)} />}
          {shown.map((employee, index) => (
            <Option
              key={employee.id}
              label={employee.name}
              detail={employee.employeeNumber}
              selected={employee.id === selected}
              onChoose={() => choose(employee.id)}
              onKeyDown={(event) => move(event, index + (query.trim() === "" ? 1 : 0))}
            />
          ))}
          {shown.length === 0 && <p role="status" className="px-[10px] py-[9px] text-sm text-muted-foreground">No employee matches “{query.trim()}”.</p>}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function Option({ label, detail, selected, muted, onChoose, onKeyDown }: {
  label: string; detail?: string; selected: boolean; muted?: boolean; onChoose: () => void; onKeyDown: (event: React.KeyboardEvent) => void;
}) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      onClick={onChoose}
      onKeyDown={onKeyDown}
      className={cn(
        "flex w-full items-center gap-[10px] rounded-sm px-[10px] py-[9px] text-left text-sm outline-none hover:bg-accent focus-visible:bg-accent",
        selected && "bg-[#f4f4f5] font-medium",
        muted && "text-muted-foreground",
      )}
    >
      <span className="truncate">{label}</span>
      {detail && <span className="shrink-0 text-xs text-muted-foreground">{detail}</span>}
      <Check className={cn("ml-auto size-4 shrink-0 text-primary", !selected && "opacity-0")} aria-hidden />
    </button>
  );
}
