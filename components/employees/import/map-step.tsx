"use client";

import { EMPLOYEE_COLUMNS, type ColumnKey, type EmployeeMapping } from "@/lib/employee-import/columns";
import type { ColumnsStep } from "@/lib/employee-import/service";
import { NOTE } from "./parts";

/** What each column of the file is used as, by position: a column of the employee template, or "" to ignore it. */
export type ColumnUses = (ColumnKey | "")[];

export function usesFromMapping(count: number, mapping: EmployeeMapping): ColumnUses {
  const uses: ColumnUses = Array.from({ length: count }, () => "");
  for (const { key } of EMPLOYEE_COLUMNS) {
    const column = mapping[key];
    if (typeof column === "number" && column >= 0 && column < count && uses[column] === "") uses[column] = key;
  }
  return uses;
}

/** The mapping the picks make, or null while a required column has no match. */
export function mappingFromUses(uses: ColumnUses): EmployeeMapping | null {
  const mapping = Object.fromEntries(EMPLOYEE_COLUMNS.map(({ key }) => [key, uses.indexOf(key) === -1 ? null : uses.indexOf(key)])) as EmployeeMapping;
  return EMPLOYEE_COLUMNS.every((column) => !column.required || mapping[column.key] !== null) ? mapping : null;
}

const FIELD = "min-w-0 flex-1 border border-zinc-200 bg-white px-[12px] py-[9px] text-sm text-zinc-900 outline-none focus:border-[#8b5cf6]";

/** Step 2, only when the headings differ from the template: say what each column means. Nothing is applied until Continue. */
export function ImportMapStep({ columns, uses, remember, onUse, onRemember }: {
  columns: ColumnsStep; uses: ColumnUses; remember: boolean; onUse: (column: number, use: ColumnKey | "") => void; onRemember: (value: boolean) => void;
}) {
  return (
    <>
      <div className="flex gap-[12px] text-xs font-medium text-[#71717a]"><span className="w-[220px] shrink-0">Column in your file</span><span>Use as</span></div>
      {columns.headers.map((heading, column) => {
        const example = columns.sample.map((row) => row[column]).find((cell) => cell);
        return (
          <div key={column} className="flex items-center gap-[12px]">
            <label htmlFor={`employee-use-${column}`} className="w-[220px] shrink-0 truncate text-sm text-[#18181b]">{heading}{example ? ` (${example})` : ""}</label>
            <select id={`employee-use-${column}`} value={uses[column]} onChange={(event) => onUse(column, event.target.value as ColumnKey | "")} className={FIELD}>
              <option value="">Ignore</option>
              {EMPLOYEE_COLUMNS.map((use) => (
                <option key={use.key} value={use.key} disabled={uses.includes(use.key) && uses[column] !== use.key}>{use.label}{use.required ? " *" : ""}</option>
              ))}
            </select>
          </div>
        );
      })}
      <label className="flex cursor-pointer items-center gap-[10px] text-sm text-[#18181b]">
        <input type="checkbox" checked={remember} onChange={(event) => onRemember(event.target.checked)} className="size-4 accent-[#5b2182]" />
        Remember this mapping for files with the same columns
      </label>
      <p className={NOTE}>A file with the template&apos;s headings skips this step. Every rule still applies: values are checked and rejected in the preview, never silently fixed.</p>
    </>
  );
}
