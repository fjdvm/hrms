import { importedLabel, periodLabel } from "@/lib/attendance-format";
import type { ImportSummary } from "@/lib/attendance-page";

const TH = "py-[6px] pr-3 text-left text-xs font-medium text-[#71717a]";
const TD = "py-[18px] pr-3 text-[13px] text-[#18181b]";

/** One row per past import. The period and the people are what its rows still hold; an import a later one fully replaced shows a dash. */
export function ImportsTable({ imports, empty }: { imports: ImportSummary[]; empty: string }) {
  if (imports.length === 0) return <p className="rounded-lg bg-muted px-[14px] py-[18px] text-center text-[13px] font-medium text-zinc-500">{empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] border-collapse">
        <thead>
          <tr>
            <th className={TH}>File</th><th className={TH}>Period</th><th className={TH}>People</th><th className={TH}>Rows</th>
            <th className={TH}>Rejected</th><th className={TH}>Imported by</th><th className={TH}>Imported</th>
          </tr>
        </thead>
        <tbody>
          {imports.map((row) => (
            <tr key={row.id} className="border-t border-[#f4f4f5]">
              <td className={TD}>{row.fileName}</td>
              <td className={TD}>{periodLabel(row.from, row.to, true)}</td>
              <td className={TD}>{row.people}</td>
              <td className={TD}>{row.rows}</td>
              <td className={TD}>{row.rejected}</td>
              <td className={TD}>{row.importedByName}</td>
              <td className={TD}>{importedLabel(row.importedAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
