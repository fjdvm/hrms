"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { checkPayPeriod, payPeriodOptions } from "@/app/(hrms)/attendance/payroll-actions";
import type { PayPeriodOption, PayrollCheck } from "@/lib/payroll-export/service";
import type { PayrollFormat } from "@/lib/payroll-export/file";

const BUTTON = "h-auto rounded-lg px-[16px] py-[9px] font-medium shadow-none";
const INCLUDES = ["Days present", "Absences", "Lates (count, minutes)", "Undertime (minutes)", "Approved leave", "Holidays", "Overtime hours"];
const FORMATS: { value: PayrollFormat; label: string }[] = [{ value: "xlsx", label: "Excel (.xlsx)" }, { value: "csv", label: "CSV" }];
const FAILED = "The file could not be made. Nothing was exported. Please try again in a moment.";

/** The same size as the loaded warning, so nothing moves when it arrives. */
function CheckSkeleton() {
  return <Skeleton className="h-[64px] w-full" />;
}

/**
 * HR picks a pay period and a format and downloads one row per Employee with attendance counts only. The pay periods are read when the dialog
 * opens, and the warning about days or Employees with no data when a period is chosen. The file is built on demand by the server and saved by
 * the browser; it is never stored.
 */
export function ExportPayrollInputs() {
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<PayPeriodOption[]>();
  const [periodId, setPeriodId] = useState<string>();
  const [check, setCheck] = useState<PayrollCheck>();
  const [format, setFormat] = useState<PayrollFormat>("xlsx");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const choose = async (value: string) => {
    setPeriodId(value); setCheck(undefined); setError(undefined);
    const result = await checkPayPeriod(Number(value));
    if (result.error || !result.check) return setError(result.error);
    setCheck(result.check);
  };
  const opened = async (value: boolean) => {
    if (busy) return;
    setOpen(value);
    if (!value) return;
    setOptions(undefined); setPeriodId(undefined); setCheck(undefined); setError(undefined); setFormat("xlsx");
    const result = await payPeriodOptions();
    if (result.error || !result.options) return setError(result.error);
    setOptions(result.options);
    if (result.options[0]) void choose(String(result.options[0].id));
  };
  const download = async () => {
    if (!periodId) return;
    setBusy(true); setError(undefined);
    try {
      const response = await fetch(`/api/attendance/payroll-inputs?period=${encodeURIComponent(periodId)}&format=${format}`, { cache: "no-store" });
      if (!response.ok) throw new Error(FAILED);
      const name = /filename="([^"]+)"/.exec(response.headers.get("Content-Disposition") ?? "")?.[1] ?? `payroll-inputs.${format}`;
      const url = URL.createObjectURL(await response.blob());
      const link = Object.assign(document.createElement("a"), { href: url, download: name });
      document.body.append(link); link.click(); link.remove(); URL.revokeObjectURL(url);
      setOpen(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : FAILED);
    }
    setBusy(false);
  };

  return (
    <Dialog open={open} onOpenChange={(value) => void opened(value)}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className={`${BUTTON} border-[#e4e4e7]`}>Export payroll inputs</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-32px)] overflow-y-auto sm:max-w-[620px]">
        <DialogHeader>
          <DialogTitle>Export payroll inputs</DialogTitle>
          <DialogDescription>{check ? `Pay period ${check.label}` : "Choose a pay period"}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-[6px]">
          <span id="pay-period-label" className="text-[13px] font-medium text-[#18181b]">Pay period <span className="text-[#dc2626]">*</span></span>
          {options ? (
            options.length === 0 ? <p className="text-sm text-zinc-500">No pay period exists yet. Set one up in Performance first.</p> : (
              <Select value={periodId} onValueChange={(value) => void choose(value)}>
                <SelectTrigger aria-labelledby="pay-period-label" className="h-auto rounded-lg bg-white px-[12px] py-[9px] shadow-none"><SelectValue placeholder="Choose a pay period" /></SelectTrigger>
                <SelectContent>{options.map((option) => <SelectItem key={option.id} value={String(option.id)}>{option.label}</SelectItem>)}</SelectContent>
              </Select>
            )
          ) : error ? null : <Skeleton className="h-[40px] w-full" />}
        </div>
        <fieldset className="flex flex-col gap-[6px]">
          <legend className="mb-[6px] text-[13px] font-medium text-[#18181b]">Format <span className="text-[#dc2626]">*</span></legend>
          {FORMATS.map(({ value, label }) => (
            <label key={value} className="flex cursor-pointer items-center gap-[10px] text-sm text-[#18181b]">
              <input type="radio" name="payroll-format" checked={format === value} onChange={() => setFormat(value)} className="size-4 accent-[#5b2a86]" />
              {label}
            </label>
          ))}
        </fieldset>
        <div className="flex flex-col gap-[6px]">
          <span className="text-[13px] font-medium text-[#18181b]">Each Employee row includes</span>
          <ul className="flex flex-wrap gap-[6px]">
            {INCLUDES.map((item) => <li key={item} className="rounded-full bg-[#f4f4f5] px-[8px] py-[2px] text-xs font-medium text-[#18181b]">{item}</li>)}
          </ul>
        </div>
        {periodId && !check && !error ? <CheckSkeleton /> : null}
        {check?.warning && <p role="status" className="rounded-lg bg-[#fef9e7] p-[12px] text-[13px] text-[#78350f]">{check.warning}</p>}
        <p className="rounded-lg bg-[#f7f5fa] p-[12px] text-[13px] text-[#5a5368]">The file holds attendance counts only: no pay rates, deductions or taxes. Cells that start with = + - or @ are exported as plain text.</p>
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)} className="shadow-none">Cancel</Button>
          <Button type="button" disabled={busy || !check} onClick={() => void download()} className="shadow-none">{busy ? "Exporting…" : "Export"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
