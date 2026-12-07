"use client";

import { Button } from "@/components/ui/button";
import type { EraseResult } from "@/lib/retention/erase";
import { holdDay } from "./hold-view";

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex flex-col gap-[2px]"><p className="text-xs font-medium text-zinc-500">{label}</p><p className="text-sm text-zinc-900">{children}</p></div>
);

/** What the erasure did, as counts and dates only: the Careers account may still be pending, and statutory records stay until their date. */
export function EraseResultView({ result, onDone }: { result: EraseResult; onDone: () => void }) {
  const employee = result.kind === "employee";
  return (
    <div className="flex flex-col gap-[16px]">
      <Row label="Erased now">Personal details{result.filesDeleted ? `, ${result.filesDeleted} ${result.filesDeleted === 1 ? "file" : "files"}` : ""}{employee ? ", the resume and application answers" : ", notes and offer details"}</Row>
      {result.careersAccount !== "none" && <Row label="Careers account">{result.careersAccount === "removed" ? "Deleted" : "Pending: Careers could not be reached. It is retried every night."}</Row>}
      <Row label="Kept for the legal period">{employee ? (result.keptUntil ? `Payroll and statutory records until ${holdDay(result.keptUntil)}` : "Payroll and statutory records") : "Nothing: the Application keeps stages, dates and scores only"}</Row>
      {employee && <Row label="Kept for rehire checks">Name, dates and rehire eligibility only</Row>}
      <Row label="Audit">Data request recorded by {result.erasedByName} on {holdDay(result.erasedOn)}, with counts and no personal data</Row>
      <p className="bg-[#f7f5fa] p-[12px] text-[13px] text-[#5a5368]">{employee ? "The record stays in HRMS as a former employee with the minimal rehire record." : "The Application stays in HRMS without personal details."} This cannot be undone.</p>
      <div className="-mx-md -mb-md mt-2 border-t border-[#ebebeb] bg-[#fafafa] px-md py-[14px] sm:-mx-lg sm:-mb-lg sm:px-lg"><Button type="button" className="shadow-none" onClick={onDone}>Done</Button></div>
    </div>
  );
}
