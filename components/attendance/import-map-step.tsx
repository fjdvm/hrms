"use client";

import { COLUMN_USES, type Mapping } from "@/lib/attendance-import/column-mapping";
import type { ColumnsStep } from "@/lib/attendance-import/service";

type Use = (typeof COLUMN_USES)[number]["key"];
/** What each column is used as, by position: a use, or "" to ignore the column. */
export type ColumnUses = Use | "";
/** One thing a column can be used as. The step is shared: attendance and the employee import each pass their own. */
export type UseChoice = { key: string; label: string; required: boolean };
type Heads = { headers: string[]; sample: string[][] };

/** The uses to show first: the remembered mapping, or the one the headings clearly name. HR confirms every row. */
export function usesFromMapping(count: number, mapping: Partial<Mapping>): ColumnUses[] {
  const uses: ColumnUses[] = Array.from({ length: count }, () => "");
  for (const { key } of COLUMN_USES) {
    const column = mapping[key];
    if (typeof column === "number" && column >= 0 && column < count && uses[column] === "") uses[column] = key;
  }
  return uses;
}

/** The mapping the picks make, or null while a required use has no column. */
export function mappingFromUses(uses: readonly ColumnUses[]): Mapping | null {
  const at = (key: Use) => { const index = uses.indexOf(key); return index === -1 ? null : index; };
  const biometricId = at("biometricId"), date = at("date"), timeIn = at("timeIn");
  return biometricId === null || date === null || timeIn === null ? null : { biometricId, date, timeIn, timeOut: at("timeOut") };
}

const ATTENDANCE_NOTE = "A recognised scanner export skips this step. Rows with a bad date or time are rejected in the preview, never silently fixed.";
const FIELD = "min-w-0 flex-1 rounded-lg border border-zinc-200 bg-white px-[12px] py-[9px] text-sm text-zinc-900 outline-none focus:border-[#8b5cf6]";

/** Step 2: say what each column of a file that is not a scanner export means. Names are never used to match, so a name column is ignored. */
export function ImportMapStep({ columns, uses, remember, onUse, onRemember, choices = COLUMN_USES, note = ATTENDANCE_NOTE }: {
  columns: Heads | ColumnsStep; uses: readonly string[]; remember: boolean; onUse: (column: number, use: ColumnUses) => void; onRemember: (value: boolean) => void;
  choices?: readonly UseChoice[]; note?: string;
}) {
  return (
    <>
      <div className="flex gap-[12px] text-xs font-medium text-[#71717a]"><span className="w-[220px] shrink-0">Column in your file</span><span>Use as</span></div>
      {columns.headers.map((heading, column) => {
        const example = columns.sample.map((row) => row[column]).find((cell) => cell);
        return (
          <div key={column} className="flex items-center gap-[12px]">
            <label htmlFor={`use-${column}`} className="w-[220px] shrink-0 truncate text-sm text-[#18181b]">{heading}{example ? ` (${example})` : ""}</label>
            <select id={`use-${column}`} value={uses[column]} onChange={(event) => onUse(column, event.target.value as ColumnUses)} className={FIELD}>
              <option value="">Ignore</option>
              {choices.map((use) => (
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
      <p className="rounded-lg bg-[#f7f5fa] p-[12px] text-[13px] text-[#5a5368]">{note}</p>
    </>
  );
}
