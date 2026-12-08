"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { RejectedRow } from "@/lib/employee-import/rules";

const FAILED = "The rejected rows could not be downloaded. Please try again.";

/** Downloads the rejected rows as an Excel file. The server builds it now from the rows held here, checks the Staff member's access, and stores nothing. */
export function DownloadRejectedRows({ rows, className }: { rows: readonly RejectedRow[]; className?: string }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(false);
  const download = async () => {
    setBusy(true); setProblem(false);
    try {
      const response = await fetch("/api/employees/import-rejected", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rows }) });
      if (!response.ok) throw new Error("download");
      const link = document.createElement("a");
      link.href = URL.createObjectURL(await response.blob());
      link.download = "employee-import-rejected-rows.xlsx";
      link.click();
      URL.revokeObjectURL(link.href);
    } catch {
      setProblem(true);
    }
    setBusy(false);
  };
  return (
    <>
      <Button type="button" variant="outline" disabled={busy || rows.length === 0} onClick={() => void download()} className={className ?? "shadow-none"}>Download rejected rows</Button>
      {problem && <span role="alert" className="text-xs text-destructive">{FAILED}</span>}
    </>
  );
}
