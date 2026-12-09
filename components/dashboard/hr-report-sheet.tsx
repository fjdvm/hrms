import { formatChange, formatFigure, formatPercentChange, toneOf } from "@/lib/hr-report/figures";
import { CERTIFICATION } from "@/lib/hr-report/notes";
import type { HrReport, Metric, ReportSection } from "@/lib/hr-report/types";

/** The print styles: while the report prints only it shows. The browser's print dialog saves it as a PDF. Page numbers use the page's own margin boxes. */
export const REPORT_PRINT_CSS = `
#hr-report-print-root { display: none; }
@media print {
  body > *:not(#hr-report-print-root) { display: none !important; }
  #hr-report-print-root { display: block !important; }
  @page { size: A4; margin: 14mm 14mm 18mm; @bottom-left { content: "Bren Raphael's · HR Report · For internal use"; font-size: 9pt; color: #71717a; } @bottom-right { content: "Page " counter(page) " of " counter(pages); font-size: 9pt; color: #71717a; } }
  .report-block { break-inside: avoid; }
}`;

const TONE = { good: "text-[#16a34a]", bad: "text-[#ea580c]", none: "text-[#18181b]" } as const;
const CELL = "border-b border-[#e4e4e7] px-[8px] py-[5px]";
const HEAD = `${CELL} bg-[#f4f4f5] text-[10px] font-medium uppercase tracking-wide text-[#52525b]`;

function MetricTable({ metrics }: { metrics: Metric[] }) {
  return (
    <table className="w-full border-collapse text-[11px]">
      <thead><tr>
        <th className={`${HEAD} text-left`}>Particulars</th><th className={`${HEAD} text-right`}>This period</th><th className={`${HEAD} text-right`}>Previous period</th>
        <th className={`${HEAD} text-right`}>Change</th><th className={`${HEAD} text-right`}>% change</th>
      </tr></thead>
      <tbody>
        {metrics.map((m) => (
          <tr key={m.label}>
            <td className={CELL}>{m.label}</td>
            <td className={`${CELL} text-right`}>{formatFigure(m.current, m.kind)}</td>
            <td className={`${CELL} text-right`}>{formatFigure(m.previous, m.kind)}</td>
            <td className={`${CELL} text-right font-medium ${TONE[toneOf(m)]}`}>{formatChange(m)}</td>
            <td className={`${CELL} text-right font-medium ${TONE[toneOf(m)]}`}>{formatPercentChange(m)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Section({ section, number, generated }: { section: ReportSection; number: number; generated: string }) {
  return (
    <section className="report-block mt-[18px]">
      <h2 className="text-[15px] font-semibold text-[#18181b]"><span className="text-[#5b2a86]">{number}.</span> {section.title}</h2>
      {section.subtitle && <p className="mb-[6px] text-[10px] text-[#71717a]">{section.subtitle}</p>}
      {section.remarks.map((remark) => <p key={remark} className="mb-[4px] bg-[#fef9e7] px-[8px] py-[4px] text-[10px] text-[#78350f]">{remark}</p>)}
      {section.metrics.length > 0 && <MetricTable metrics={section.metrics} />}
      {section.tables.map((table) => (
        <div key={table.title} className="mt-[10px]">
          <p className="mb-[3px] text-[11px] font-medium">{table.title}{table.asOf ? <span className="font-normal text-[#71717a]"> (as of {generated})</span> : null}</p>
          <table className="w-full border-collapse text-[11px]">
            <thead><tr>{table.columns.map((column, i) => <th key={column} className={`${HEAD} ${i === 0 ? "text-left" : "text-right"}`}>{column}</th>)}</tr></thead>
            <tbody>{table.rows.map((row, r) => <tr key={r}>{row.map((cell, i) => <td key={i} className={`${CELL} ${i === 0 ? "" : "text-right"}`}>{typeof cell === "number" ? cell.toLocaleString("en-US") : cell}</td>)}</tr>)}</tbody>
          </table>
        </div>
      ))}
    </section>
  );
}

/**
 * The printable HR Report, on A4 pages. It is square-cornered like the rest of HRMS. The signature (when given) is an image URL or data URL drawn above the
 * Prepared by line; it lives only in the browser unless the Staff member saved it. The footer and page numbers come from the print styles.
 */
export function HrReportSheet({ report, signature }: { report: HrReport; signature: string | null }) {
  const generated = new Date(report.generatedAt);
  const when = generated.toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" });
  const day = generated.toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
  return (
    <div id="hr-report-print-root" className="bg-white font-sans text-[#18181b]">
      <header className="flex items-start justify-between border-b-2 border-[#5b2a86] pb-[10px]">
        <div>
          <p className="font-[family-name:var(--font-fraunces)] text-[22px] font-semibold text-[#2a0f3f]">Bren Raphael&apos;s</p>
          <p className="text-[10px] font-medium uppercase tracking-widest text-[#5b2a86]">Human Resource Management System</p>
        </div>
        <div className="text-right"><p className="text-[16px] font-semibold">HR Report</p><p className="text-[11px] text-[#71717a]">{report.range.label}</p></div>
      </header>
      <dl className="mt-[10px] grid grid-cols-4 gap-[10px] border border-[#e4e4e7] bg-[#fafafa] p-[10px] text-[11px]">
        <div><dt className="text-[9px] uppercase text-[#71717a]">Range</dt><dd className="font-medium">{report.range.start} to {report.range.end}</dd></div>
        <div><dt className="text-[9px] uppercase text-[#71717a]">Compared with</dt><dd className="font-medium">{report.range.previousStart} to {report.range.previousEnd}</dd></div>
        <div><dt className="text-[9px] uppercase text-[#71717a]">Prepared by</dt><dd className="font-medium">{report.preparedBy}</dd></div>
        <div><dt className="text-[9px] uppercase text-[#71717a]">Generated</dt><dd className="font-medium">{when}</dd></div>
        <div className="col-span-4"><dt className="text-[9px] uppercase text-[#71717a]">Includes</dt><dd>{report.includes.join(", ")}</dd></div>
      </dl>
      {report.tiles.length > 0 && (
        <div className="report-block mt-[12px] grid grid-cols-4 gap-[8px]">
          {report.tiles.map((tile) => (
            <div key={tile.label} className="border border-[#e4e4e7] p-[8px]">
              <p className="text-[9px] uppercase text-[#71717a]">{tile.label}</p><p className="text-[16px] font-semibold">{tile.figure}</p><p className="text-[9px] text-[#71717a]">{tile.detail}</p>
            </div>
          ))}
        </div>
      )}
      {report.sections.map((section, index) => <Section key={section.id} section={section} number={index + 1} generated={day} />)}
      <section className="report-block mt-[18px]">
        <h2 className="text-[15px] font-semibold">Notes to the report</h2>
        <ol className="mt-[4px] list-decimal pl-[18px] text-[11px] leading-[1.5]">
          {report.notes.map((note) => <li key={note}>{note}</li>)}
          {signature && <li>{CERTIFICATION}</li>}
        </ol>
      </section>
      <section className="report-block mt-[30px] grid grid-cols-2 gap-[40px] text-[11px]">
        <div><div className="border-b border-[#71717a] pb-[3px] text-[13px] font-medium">{report.preparedBy}</div><p className="mt-[3px] text-[#71717a]">Prepared by</p></div>
        <div>
          <div className="flex h-[48px] items-end border-b border-[#71717a]">
            {/* eslint-disable-next-line @next/next/no-img-element -- a data URL or short-lived signed address, drawn once for printing */}
            {signature && <img src={signature} alt="Signature" className="max-h-[46px] max-w-full object-contain" />}
          </div>
          <p className="mt-[3px] text-[#71717a]">Signature</p>
        </div>
      </section>
    </div>
  );
}
