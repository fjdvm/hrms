import * as XLSX from "@e965/xlsx";
import { describe, expect, it } from "vitest";
import { IMPORT_COLUMNS } from "@/lib/employee-import/headings";
import { parseRejectedRows, rejectedRowsFile } from "@/lib/employee-import/rejected-file";
import type { RejectedRow } from "@/lib/employee-import/rules";

const cells = (over: Record<string, string> = {}) => Object.fromEntries(IMPORT_COLUMNS.map(({ key }) => [key, over[key] ?? `${key}-value`])) as RejectedRow["values"];
const rows: RejectedRow[] = [
  { line: 3, reason: "Already exists", values: cells({ employeeNumber: "BR-1" }) },
  { line: 9, reason: "=cmd|' /C calc'!A0", values: cells({ firstName: "=HYPERLINK(\"x\")", lastName: "+1", email: "-2", phone: "@3" }) },
];
const read = (file: { body: Uint8Array }) => XLSX.utils.sheet_to_json<string[]>(XLSX.read(file.body, { type: "array" }).Sheets["Rejected rows"], { header: 1, raw: false });

describe("rejected rows file", () => {
  it("has the row number, the reason and the template's headings, then every rejected row's original values", () => {
    const table = read(rejectedRowsFile(rows));
    expect(table[0]).toEqual(["Row", "Reason", ...IMPORT_COLUMNS.map((column) => column.heading)]);
    expect(table).toHaveLength(3);
    expect(table[1].slice(0, 3)).toEqual(["3", "Already exists", "BR-1"]);
    expect(table[1]).toHaveLength(IMPORT_COLUMNS.length + 2);
  });

  it("writes a cell that starts with = + - or @ as plain text", () => {
    const table = read(rejectedRowsFile(rows));
    expect(table[2][1]).toBe("'=cmd|' /C calc'!A0");
    expect(table[2].slice(2).filter((cell) => /^'[=+\-@]/.test(cell))).toHaveLength(4);
  });

  it("reads back what the dialog sent, and refuses anything else", () => {
    expect(parseRejectedRows(JSON.parse(JSON.stringify(rows)))).toEqual(rows);
    expect(parseRejectedRows({})).toBeNull();
    expect(parseRejectedRows([{ line: 1.5, reason: "r", values: cells() }])).toBeNull();
    expect(parseRejectedRows([{ line: 1, reason: "x".repeat(501), values: cells() }])).toBeNull();
  });
});
